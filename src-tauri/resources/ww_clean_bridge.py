"""Bridge between the launcher UI and ww-manager's `ww clean` implementation.

The launcher stays a thin wrapper around the installed ww-manager package: this
bridge only calls its public manager/clean functions and returns JSON.

Released ww-manager 2.5.0 calls ``os.stat_result.st_blocks`` while measuring
cleanup targets. Windows does not provide that attribute, so ``ww clean``
raises AttributeError on this platform (also true for upstream main at the time
of writing). On Windows only, this bridge supplies a cluster-rounded allocated
size estimate; deletion and every safety check still run through upstream.
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import shutil
import sys
import traceback
from pathlib import Path
from typing import Any, Callable, Dict, Optional

CLUSTER_BYTES = 4096


def _round_allocated(size: int) -> int:
    """Estimate allocated bytes from file length when st_blocks is unavailable."""
    if size <= 0:
        return 0
    return ((size + CLUSTER_BYTES - 1) // CLUSTER_BYTES) * CLUSTER_BYTES


def _install_windows_compat() -> None:
    """Patch only ww-manager builds that still assume POSIX ``st_blocks``.

    Upstream main 6fcda1b (2026-12-18, after the 2.5.0 release) added
    ``_allocated_bytes`` and fixed uninstall state normalisation itself. On
    that build this function leaves the disk-usage functions untouched and
    the reset wrapper below becomes a no-op for already-valid state.
    """
    if os.name != "nt":
        return
    try:
        import ww_manager.base.disk_usage as du
        import ww_manager.commands.clean as clean
    except Exception:
        return
    needs_disk_compat = not hasattr(du, "_allocated_bytes")
    if needs_disk_compat and (not hasattr(du, "_walk_sizes") or not hasattr(clean, "subtree_usage")):
        return

    if needs_disk_compat:
        def walk_sizes(path: Path) -> tuple:
            files = 0
            logical = 0
            allocated = 0
            for root, _dirs, names in os.walk(path):
                for name in names:
                    entry = Path(root) / name
                    try:
                        st = entry.stat()
                    except OSError:
                        continue
                    if entry.is_symlink():
                        continue
                    files += 1
                    logical += st.st_size
                    allocated += _round_allocated(st.st_size)
            return files, logical, allocated

        def subtree_usage(path: Path) -> tuple:
            if not path.exists():
                return 0, 0, 0, 0
            if not path.is_dir():
                try:
                    st = path.stat()
                except OSError:
                    return 0, 0, 0, 0
                return 1, st.st_size, _round_allocated(st.st_size), 0
            files, logical, allocated = du._walk_sizes(path)
            # NTFS has no reflink-shared extents to report through st_blocks here.
            return files, logical, allocated, 0

        du._walk_sizes = walk_sizes
        du.subtree_usage = subtree_usage
        clean.subtree_usage = subtree_usage

    # ww-manager 2.5.0's reset_install_state pops "versions", but its reader
    # rejects a state file without that dict. Newer main already writes the
    # normalised state, so only repair a result that is actually invalid.
    original_reset = getattr(clean, "reset_install_state", None)
    if original_reset is not None and not getattr(clean, "_launcher_reset_wrapped", False):
        from ww_manager.base.fs import Workspace
        from ww_manager.base.paths import STATE

        def reset_install_state(game_dir: Path) -> None:
            original_reset(game_dir)
            workspace = Workspace(game_dir)
            try:
                state = workspace.read_json(STATE)
            except Exception:
                return
            if (
                isinstance(state, dict)
                and isinstance(state.get("versions"), dict)
                and isinstance(state.get("incomplete"), list)
                and "active_tier" in state
            ):
                return
            if not isinstance(state, dict):
                state = {}
            state.setdefault("versions", {})
            state.setdefault("incomplete", [])
            state.setdefault("active_tier", None)
            try:
                workspace.write_json(STATE, state)
            except Exception:
                return

        clean.reset_install_state = reset_install_state
        clean._launcher_reset_wrapped = True


def _load_upstream() -> Dict[str, Any]:
    _install_windows_compat()
    from ww_manager.commands import clean
    from ww_manager.commands.interactive import installed_tiers
    from ww_manager.core import WGameManager
    from ww_manager.game.launcher import detect_server

    return {
        "clean": clean,
        "installed_tiers": installed_tiers,
        "manager": WGameManager,
        "detect_server": detect_server,
    }


def _usage_dict(usage: Any) -> Dict[str, int]:
    return {
        "files": int(usage.files),
        "logical": int(usage.logical),
        "exclusive": int(usage.exclusive),
        "shared": int(usage.shared),
    }


def _open_game(upstream: Dict[str, Any], game_dir: Path) -> tuple:
    detect_server = upstream["detect_server"]
    server = detect_server(game_dir)
    mgr = upstream["manager"](game_dir, server)
    active = detect_server(game_dir, None)
    tiers = upstream["installed_tiers"](mgr)
    return mgr, active, tiers


def build_summary(game_dir: Path) -> Dict[str, Any]:
    upstream = _load_upstream()
    clean = upstream["clean"]
    mgr, active, tiers = _open_game(upstream, game_dir)
    try:
        active_tier = mgr._read_resource_state().get("active_tier") or ""
    except Exception:
        active_tier = ""
    categories = []
    for category in clean.CATEGORY_ORDER:
        targets = clean.category_targets(mgr.game_folder, category, tiers, active)
        items = []
        for target in targets:
            usage = clean.target_usage(target)
            items.append(
                {
                    "key": target.key,
                    "label": target.label,
                    "cleanup": target.cleanup,
                    "active": bool(target.active),
                    "tier": target.tier or "",
                    "server": target.server or "",
                    "empty": bool(usage.empty),
                    "usage": _usage_dict(usage),
                    "path_count": len(target.paths),
                }
            )
        categories.append(
            {
                "key": category,
                "label": clean.category_label(category),
                "description": clean.category_description(category),
                "targets": items,
            }
        )
    return {
        "ok": True,
        "action": "summary",
        "game_dir": str(mgr.game_folder),
        "active_server": active or "",
        "active_tier": active_tier,
        "tiers": list(tiers),
        "categories": categories,
    }


def delete_target(
    game_dir: Path,
    category: str,
    key: str,
    confirmed: bool,
    confirm_server: Optional[str],
) -> Dict[str, Any]:
    if not confirmed:
        raise RuntimeError("缺少确认标记，未执行清理")
    upstream = _load_upstream()
    clean = upstream["clean"]
    mgr, active, tiers = _open_game(upstream, game_dir)
    targets = clean.category_targets(mgr.game_folder, category, tiers, active)
    target = next((item for item in targets if item.key == key), None)
    if target is None:
        raise RuntimeError(f"清理项不存在或已变化: {category}/{key}")
    if target.active:
        raise RuntimeError(f"{target.label} 正在使用中，请先切换到其他服务器")
    usage_before = clean.target_usage(target)
    if usage_before.empty:
        raise RuntimeError(f"{target.label} 没有可删除内容")
    if target.cleanup == clean.CLEANUP_UNINSTALL and confirm_server != target.server:
        raise RuntimeError("卸载游戏本体需要输入正确的服务器名确认")

    try:
        free_before = shutil.disk_usage(mgr.game_folder).free
    except OSError:
        free_before = None

    if target.cleanup == clean.CLEANUP_TIER and target.tier:
        mgr.remove_resource_tier(target.tier)
        freed = usage_before
    else:
        freed = clean.remove_target(mgr.game_folder, target)

    try:
        free_after = shutil.disk_usage(mgr.game_folder).free
    except OSError:
        free_after = None
    free_delta = None
    if free_before is not None and free_after is not None:
        free_delta = int(free_after - free_before)

    return {
        "ok": True,
        "action": "delete",
        "key": target.key,
        "label": target.label,
        "cleanup": target.cleanup,
        "tier": target.tier or "",
        "server": target.server or "",
        "usage_before": _usage_dict(usage_before),
        "freed": _usage_dict(freed),
        "free_delta": free_delta,
    }


def _write_result(out_path: str, payload: Dict[str, Any]) -> None:
    path = Path(out_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    os.replace(temp, path)


def _parse_args(argv: list) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Launcher bridge for ww-manager clean")
    sub = parser.add_subparsers(dest="command", required=True)

    summary = sub.add_parser("summary")
    summary.add_argument("--game-dir", required=True)
    summary.add_argument("--out", required=True)

    delete = sub.add_parser("delete")
    delete.add_argument("--game-dir", required=True)
    delete.add_argument("--category", required=True)
    delete.add_argument("--key", required=True)
    delete.add_argument("--out", required=True)
    delete.add_argument("--confirmed", action="store_true")
    delete.add_argument("--confirm-server", default=None)
    return parser.parse_args(argv)


def main(argv: Optional[list] = None) -> int:
    args = _parse_args(sys.argv[1:] if argv is None else argv)
    logging.disable(logging.CRITICAL)
    out_path = args.out
    try:
        game_dir = Path(args.game_dir).resolve()
        if not game_dir.is_dir():
            raise RuntimeError(f"游戏目录不存在: {game_dir}")
        if args.command == "summary":
            payload = build_summary(game_dir)
        else:
            payload = delete_target(
                game_dir, args.category, args.key, bool(args.confirmed), args.confirm_server
            )
        code = 0
    except Exception as exc:  # report every failure back to the GUI as JSON
        payload = {
            "ok": False,
            "error_type": type(exc).__name__,
            "error": str(exc),
            "trace": traceback.format_exc(limit=8),
        }
        code = 1
    try:
        _write_result(out_path, payload)
    except Exception:
        return 2
    return code


if __name__ == "__main__":
    raise SystemExit(main())
