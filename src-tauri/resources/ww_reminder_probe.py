"""In-app incremental-update reminder probe built on upstream ww-manager.

Run with the installed ww-manager Python environment (site-packages are never
modified). The script reuses upstream's own context detection, schedule/notice
parsing and cache refresh, bundle selection, timestamps and reminder wording:

* ``ww_manager.commands.incremental_reminder`` for the cache files
  (``%APPDATA%\\ww_manager\\incremental_reminder.json`` and
  ``incremental_schedule.json``), TTL / retry cooldown, detection window and
  ``select_incremental_bundle`` based availability;
* ``ww_manager.ui.reminder.incremental_reminder_text`` for the title / body;
* ``schedule_hint_lines`` for the schedule lines.

GUI adaptations (deliberate, documented in docs/REDESIGN-v0.7-PROPOSAL.md):

* ``remind.incremental`` remains the switch. ``remind.desktop`` is the
  upstream Linux notify-send option and is not used for Windows in-app UI.
* The terminal TTY gate (``sys.stderr.isatty()``) does not apply: the launcher
  calls this probe explicitly and renders a non-modal in-app reminder.
* Formal incremental bundles (signature ends with ``|formal``, i.e. small
  updates that are already released) stay visible outside the "3 days before
  maintenance" window as long as upstream still reports an available bundle.
  Predownload bundles keep the upstream window and ``predownload_at`` gate.

stdout is a single JSON object; any upstream logging is redirected to stderr.
"""

from __future__ import annotations

import argparse
import contextlib
import json
import sys
import time
import traceback
from pathlib import Path
from typing import Any, Dict, List, Optional


def _payload(context: Any = None, reason: Optional[str] = None) -> Dict[str, Any]:
    return {
        "available": False,
        "isPredownload": False,
        "targetVersion": "",
        "title": "",
        "body": "",
        "scheduleLines": [],
        "signature": "",
        "checkedAt": None,
        "server": getattr(context, "server", "") or "",
        "tier": getattr(context, "tier", "") or "",
        "commonVersion": getattr(context, "common_version", "") or "",
        "tierVersion": getattr(context, "tier_version", "") or "",
        "releaseKind": "unknown",
        "applyPolicy": "none",
        "suppressedReason": reason,
    }


def _canonical_metadata(
    ir: Any,
    context: Any,
    entry: Dict[str, Any],
    now: float,
    maintenance_end: Optional[float],
) -> Dict[str, str]:
    """Recompute live apply policy while reusing upstream release classification."""
    signature = entry.get("signature") if isinstance(entry.get("signature"), str) else ""
    target = entry.get("target_version") if isinstance(entry.get("target_version"), str) else ""
    recorded_predownload = entry.get("predownload")
    is_predownload = (
        recorded_predownload
        if isinstance(recorded_predownload, bool)
        else signature.endswith("|predownload")
    )
    release_kind = entry.get("release_kind")
    if not isinstance(release_kind, str) or not release_kind:
        classify = getattr(ir, "classify_release_kind", None)
        release_kind = (
            classify(getattr(context, "common_version", "") or "", target)
            if classify is not None
            else "unknown"
        )
    policy_fn = getattr(ir, "update_apply_policy", None)
    if policy_fn is not None:
        apply_policy = policy_fn(is_predownload, maintenance_end, now)
    else:
        apply_policy = (
            "wait_until_maintenance"
            if is_predownload and (maintenance_end is None or now < maintenance_end)
            else "immediate"
        )
    return {
        "releaseKind": release_kind,
        "applyPolicy": apply_policy,
        "predownload": is_predownload,
    }


def _checked_at(entry: Any) -> Optional[float]:
    from ww_manager.game import schedule

    if not isinstance(entry, dict):
        return None
    return schedule.parse_number(entry.get("checked_at"))


def _result_from_entry(
    entry: Any,
    context: Any,
    schedule_lines: List[str],
    detection_allowed: bool,
    now: float,
    maintenance_end: Optional[float],
) -> Dict[str, Any]:
    """Turn one upstream cache entry into the probe payload.

    Formal bundles are returned regardless of the maintenance-window gate;
    predownload bundles still require upstream's ``_detection_allowed``.
    """
    from ww_manager.commands import incremental_reminder as ir
    from ww_manager.ui.reminder import incremental_reminder_text

    result = _payload(context)
    result["scheduleLines"] = list(schedule_lines or [])
    result["checkedAt"] = _checked_at(entry)
    if not isinstance(entry, dict) or entry.get("available") is not True:
        result["suppressedReason"] = "unavailable"
        return result

    signature = entry.get("signature")
    signature = signature if isinstance(signature, str) else ""
    target = entry.get("target_version")
    target = target if isinstance(target, str) else ""
    metadata = _canonical_metadata(ir, context, entry, now, maintenance_end)
    is_predownload = metadata["predownload"]
    result["signature"] = signature
    result["targetVersion"] = target
    result["isPredownload"] = is_predownload
    result["releaseKind"] = metadata["releaseKind"]
    result["applyPolicy"] = metadata["applyPolicy"]
    if is_predownload and not detection_allowed:
        result["suppressedReason"] = "predownload-window"
        return result

    title, body = incremental_reminder_text(target, result["scheduleLines"])
    result["title"] = title
    result["body"] = body
    result["available"] = True
    result["suppressedReason"] = None
    return result


def _run_probe(game_folder: Path, now: Optional[float] = None) -> Dict[str, Any]:
    from ww_manager.base import settings
    from ww_manager.base.i18n import set_language
    from ww_manager.commands import incremental_reminder as ir

    try:
        set_language(settings.get("lang"))
    except Exception:
        pass

    if not settings.get("remind.incremental"):
        return _payload(reason="disabled")

    try:
        context = ir.build_context(Path(game_folder))
    except Exception:
        context = None
    if context is None:
        return _payload(reason="no-context")

    current = time.time() if now is None else float(now)

    try:
        if ir._has_pending_plan(context):
            result = _payload(context, "pending-plan")
            plan_metadata = getattr(ir, "plan_update_metadata", None)
            if plan_metadata is not None:
                schedule_cache = ir._load_schedule_cache(ir._schedule_cache_file())
                schedule_hint = ir._schedule_hint_from_cache(schedule_cache, context)
                maintenance_end = getattr(schedule_hint, "maintenance_end", None)
                if not isinstance(maintenance_end, (int, float)):
                    maintenance_end = None
                metadata = plan_metadata(Path(game_folder), context.tier, maintenance_end, current)
                if isinstance(metadata, dict):
                    result["targetVersion"] = metadata.get("target_version", "")
                    result["isPredownload"] = bool(metadata.get("predownload"))
                    result["releaseKind"] = metadata.get("release_kind") or "unknown"
                    result["applyPolicy"] = metadata.get("apply_policy") or "none"
            return result
    except Exception:
        pass

    # Same upstream schedule cache and refresh policy (24h calendar retry,
    # 6h notice retry, latest valid notice or calendar window).
    schedule_path = ir._schedule_cache_file()
    schedule_cache = ir._load_schedule_cache(schedule_path)
    try:
        window, notice = ir._refresh_schedule_cache(schedule_path, schedule_cache, context, current)
    except Exception:
        # A broken/unsupported calendar must not crash the launcher probe;
        # fall back to whatever valid upstream cache is already on disk.
        window, notice = None, None
        try:
            from ww_manager.game import schedule

            windows = ir._calendar_windows(schedule_cache)
            window = schedule.calendar_window(windows, context.common_version)
            notice = schedule.parse_notice(schedule_cache.get("notice"), context.common_version)
        except Exception:
            window, notice = None, None

    detection_allowed = ir._detection_allowed(window, notice, current)
    anchor = ir._predownload_time(notice) if window is not None else None
    schedule_hint = ir._schedule_hint_from_cache(schedule_cache, context)
    schedule_lines = ir.schedule_hint_lines(schedule_hint)
    maintenance_end = getattr(schedule_hint, "maintenance_end", None)
    if not isinstance(maintenance_end, (int, float)):
        maintenance_end = None

    cache_path = ir._cache_file()
    cache = ir._load_cache(cache_path)
    entries = cache["entries"]
    entry = entries.get(context.key)

    # Fresh cache: 30 minute TTL. For a cached predownload entry the upstream
    # anchor (checked_at >= notice.predownload_at) is additionally required;
    # a cached formal small update is not tied to the maintenance window.
    if ir._is_fresh(entry, current, None) and isinstance(entry, dict):
        signature = entry.get("signature") if isinstance(entry.get("signature"), str) else ""
        cached_predownload = entry.get("available") is True and signature.endswith("|predownload")
        anchor_ok = (not cached_predownload) or ir._is_fresh(entry, current, anchor)
        if not cached_predownload or anchor_ok:
            return _result_from_entry(
                entry, context, schedule_lines, detection_allowed, current, maintenance_end
            )

    # Upstream retry cooldown: a recent failed/in-flight attempt is not repeated.
    if ir._recent_attempt(entry, current):
        result = _payload(context, "retry-cooldown")
        result["scheduleLines"] = list(schedule_lines)
        result["checkedAt"] = _checked_at(entry)
        return result

    # Mark the attempt before touching the network so concurrent launchers
    # and a mid-flight failure respect the same 5 minute upstream cooldown.
    updated: Dict[str, Any] = dict(entry) if isinstance(entry, dict) else {}
    updated["attempted_at"] = current
    entries[context.key] = updated
    ir._save_cache(cache_path, cache)

    try:
        bundle = ir._fetch_bundle_config(context.server)
        versions = {"common": context.common_version, context.tier: context.tier_version}
        selected = ir.select_incremental_bundle(bundle, versions, context.tier)
    except Exception:
        result = _payload(context, "network-error")
        result["scheduleLines"] = list(schedule_lines)
        result["checkedAt"] = _checked_at(entry)
        return result

    checked: Dict[str, Any] = dict(updated)
    checked["checked_at"] = current
    checked["attempted_at"] = current
    if selected is None:
        checked["available"] = False
        checked["signature"] = ""
        checked["target_version"] = ""
        checked["predownload"] = False
        checked["release_kind"] = "unknown"
        checked["apply_policy"] = "none"
        checked.pop("notified_signature", None)
        entries[context.key] = checked
        ir._save_cache(cache_path, cache)
        return _result_from_entry(checked, context, schedule_lines, detection_allowed, current, maintenance_end)

    # Reuse upstream's exact signature / target version helpers so the cache
    # entry remains compatible with ww-manager's own terminal reminder.
    signature = ir._availability_signature(context, selected)
    target_version = ir._target_version(selected)
    checked["available"] = True
    checked["signature"] = signature
    checked["target_version"] = target_version
    update_metadata = getattr(ir, "update_metadata", None)
    if update_metadata is not None and selected is not None:
        metadata = update_metadata(context, selected, maintenance_end, current)
        checked["predownload"] = bool(metadata.get("predownload"))
        checked["release_kind"] = metadata.get("release_kind") or "unknown"
        checked["apply_policy"] = metadata.get("apply_policy") or "none"
    entries[context.key] = checked
    ir._save_cache(cache_path, cache)
    return _result_from_entry(checked, context, schedule_lines, detection_allowed, current, maintenance_end)


def probe(game_folder: Path, now: Optional[float] = None) -> Dict[str, Any]:
    """Public entry used by the contract tests; never raises."""
    try:
        return _run_probe(Path(game_folder), now=now)
    except Exception as exc:  # never let the launcher show an error dialog
        traceback.print_exc(file=sys.stderr)
        return _payload(reason="probe-error:" + type(exc).__name__)


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="ww-launcher incremental reminder probe")
    parser.add_argument("--game-dir", required=True, help="Wuthering Waves game folder")
    parser.add_argument("--now", type=float, default=None, help="override current Unix time (tests)")
    args = parser.parse_args(argv)
    try:
        with contextlib.redirect_stdout(sys.stderr):
            result = probe(Path(args.game_dir), now=args.now)
    except Exception as exc:
        traceback.print_exc(file=sys.stderr)
        result = _payload(reason="probe-error:" + type(exc).__name__)
    sys.stdout.write(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n")
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
