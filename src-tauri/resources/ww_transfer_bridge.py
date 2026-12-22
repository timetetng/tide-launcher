#!/usr/bin/env python3
"""Structured transfer progress/checkpoint bridge for the launcher.

This script runs the installed ww-manager CLI in-process without modifying the
upstream package. It taps Rich's progress objects in memory and taps the
network download entry point so the launcher can distinguish real transfer
bytes from local verification. Protocol lines are written to the original
stdout; every human-readable upstream line is redirected to stderr and becomes
the normal launcher run log.

Protocol prefix: @@WW_TRANSFER@@ followed by one JSON object per line.
"""

from __future__ import annotations

import json
import os
import sys
import threading
import time
import traceback

PROTOCOL_PREFIX = "@@WW_TRANSFER@@"
_UNSET = object()


def _split_protocol_args(argv):
    if "--" in argv:
        return argv[argv.index("--") + 1 :]
    return argv[1:]


ww_args = _split_protocol_args(sys.argv[1:])

# Keep a private handle to the original stdout for JSON events, then point fd 1
# at stderr so upstream prints/logs never corrupt the protocol stream.
_protocol_fd = os.dup(1)
os.dup2(2, 1)
_protocol = os.fdopen(_protocol_fd, "w", encoding="utf-8", buffering=1)
_protocol_lock = threading.Lock()


def emit(payload):
    line = PROTOCOL_PREFIX + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n"
    with _protocol_lock:
        try:
            _protocol.write(line)
            _protocol.flush()
        except (OSError, ValueError):
            pass


class BridgeState:
    def __init__(self):
        self.lock = threading.RLock()
        self.network_calls = 0
        self.progress = {}
        self.local_work = 0

    def network_enter(self):
        with self.lock:
            self.network_calls += 1

    def network_leave(self):
        with self.lock:
            self.network_calls = max(0, self.network_calls - 1)


state = BridgeState()


def _install_hooks():
    try:
        from ww_manager.base import download as download_mod
    except Exception as exc:  # package missing / different upstream layout
        emit({"event": "bridge-unavailable", "message": f"无法载入 ww-manager：{exc}"})
        return False

    original_download = getattr(download_mod, "download_single_file", None)
    if original_download is None:
        emit({"event": "bridge-unavailable", "message": "当前 ww-manager 没有 download_single_file 接口"})
        return False
    if not getattr(original_download, "_ww_transfer_bridge_wrapped", False):
        def wrapped_download(*args, **kwargs):
            state.network_enter()
            try:
                return original_download(*args, **kwargs)
            finally:
                state.network_leave()

        wrapped_download._ww_transfer_bridge_wrapped = True
        download_mod.download_single_file = wrapped_download

    from rich.progress import Progress

    original_start = Progress.start
    original_stop = Progress.stop
    if not getattr(original_start, "_ww_transfer_bridge_wrapped", False):
        def wrapped_start(self, *args, **kwargs):
            result = original_start(self, *args, **kwargs)
            with state.lock:
                state.progress[id(self)] = self
            _ensure_reporter()
            return result

        def wrapped_stop(self, *args, **kwargs):
            try:
                return original_stop(self, *args, **kwargs)
            finally:
                with state.lock:
                    state.progress.pop(id(self), None)

        wrapped_start._ww_transfer_bridge_wrapped = True
        wrapped_stop._ww_transfer_bridge_wrapped = True
        Progress.start = wrapped_start
        Progress.stop = wrapped_stop

    # Upstream's predownload pre-check verifies already cached packages with
    # base.verify.check_files() WITHOUT a Rich progress object. After a large
    # predownload has finished, running it again can re-hash tens of GB in
    # silence; the launcher's no-output watchdog would otherwise mistake that
    # legitimate local disk/CPU work for a hung helper. Report a lightweight
    # activity heartbeat only while check_files is actually executing.
    try:
        from ww_manager.base import verify as verify_mod

        original_check_files = getattr(verify_mod, "check_files", None)
        if callable(original_check_files) and not getattr(
            original_check_files, "_ww_transfer_bridge_wrapped", False
        ):

            def wrapped_check_files(*args, **kwargs):
                with state.lock:
                    state.local_work += 1
                # The reporter starts with the first Rich progress normally;
                # a pre-check may run before any progress exists.
                _ensure_reporter()
                try:
                    return original_check_files(*args, **kwargs)
                finally:
                    with state.lock:
                        state.local_work = max(0, state.local_work - 1)

            wrapped_check_files._ww_transfer_bridge_wrapped = True
            verify_mod.check_files = wrapped_check_files
    except Exception:
        # Older/newer upstream layouts may not expose this helper; transfer
        # progress hooks above still work without the extra heartbeat.
        pass
    return True


def _plain(value):
    if value is None:
        return ""
    try:
        from rich.text import Text
        if isinstance(value, Text):
            text = value.plain
        else:
            raw = str(value)
            text = Text.from_markup(raw).plain if "[" in raw else raw
    except Exception:
        text = str(value)
    return " ".join(text.split())


def _task_snapshot(task):
    kind = task.fields.get("kind") if getattr(task, "fields", None) else None
    total = task.total
    completed = task.completed if task.completed is not None else 0
    finished = bool(getattr(task, "finished", False))
    try:
        total_value = float(total) if total is not None else None
    except (TypeError, ValueError):
        total_value = None
    try:
        completed_value = float(completed or 0)
    except (TypeError, ValueError):
        completed_value = 0.0
    return {
        "id": str(task.id),
        "description": _plain(task.description),
        "kind": kind if isinstance(kind, str) else None,
        "total": total_value,
        "completed": completed_value,
        "finished": finished,
    }


def _snapshot(progress):
    try:
        with progress._lock:
            tasks = [_task_snapshot(task) for task in progress.tasks]
    except Exception:
        return None
    if not tasks:
        return None
    ignored_kinds = {"stage_overall", "stage_group", "overall", "group"}
    overall = next((t for t in tasks if t["kind"] == "download_overall"), None)
    if overall is None:
        overall = next(
            (
                t
                for t in tasks
                if t["total"] is not None and t["kind"] not in ignored_kinds
            ),
            None,
        )
    if overall is None or overall["total"] is None:
        return None
    files = [
        t
        for t in tasks
        if t is not overall
        and t["total"] is not None
        and t["kind"] not in ignored_kinds
        and not t["finished"]
    ]
    file_name = None
    if files:
        # Prefer a file that is still progressing; otherwise show the first queued item.
        active = next((t for t in files if t["completed"] < t["total"]), files[0])
        desc = active["description"]
        normalized = desc.replace("\\", "/").rstrip("/")
        tail = normalized.rsplit("/", 1)[-1] if "/" in normalized else desc
        file_name = (tail or desc)[:140]
    total = float(overall["total"] or 0)
    completed = max(0.0, float(overall["completed"] or 0))
    return {
        "id": str(id(progress)),
        "description": overall["description"][:140],
        "completed": completed,
        "total": total,
        "file": file_name,
        "task_count": len(files),
    }


_reporter_started = False
_reporter_stop = threading.Event()


def _ensure_reporter():
    global _reporter_started
    with state.lock:
        if _reporter_started:
            return
        _reporter_started = True
    thread = threading.Thread(target=_report_loop, name="ww-transfer-reporter", daemon=True)
    thread.start()


def _report_loop():
    prev_instance = None
    prev_time = time.monotonic()
    prev_completed = None
    speed = 0.0
    last_emit = 0.0
    last_fingerprint = None
    last_activity_fp = None
    last_activity_emit = 0.0
    while not _reporter_stop.is_set():
        time.sleep(0.12)
        now = time.monotonic()
        try:
            with state.lock:
                instances = list(state.progress.values())
                network_active = state.network_calls > 0
                local_checking = state.local_work > 0
            # Non-download Rich progress phases (checkout processing, apply,
            # migration, ...) have no byte task snapshots. Emit a separate
            # lightweight activity heartbeat so the launcher's stall watchdog
            # does not mistake legitimate local work for a frozen helper.
            activity_parts = []
            for instance in instances:
                if instance.__class__.__name__ == "DownloadTaskProgress":
                    continue
                try:
                    with instance._lock:
                        activity_parts.append(
                            (
                                str(id(instance)),
                                tuple(
                                    (
                                        str(task.id),
                                        round(float(task.completed or 0)),
                                        round(float(task.total or 0)),
                                    )
                                    for task in instance.tasks
                                ),
                            )
                        )
                except Exception:
                    continue
            activity_fp = tuple(activity_parts)
            # A long check_files verification has no progress task; a steady
            # heartbeat (only while it is running) keeps the watchdog informed.
            if local_checking and now - last_activity_emit >= 0.45:
                emit({"event": "activity", "timestamp_ms": int(time.time() * 1000)})
                last_activity_emit = now
            if activity_fp and (activity_fp != last_activity_fp or now - last_activity_emit >= 0.45):
                emit({"event": "activity", "timestamp_ms": int(time.time() * 1000)})
                last_activity_emit = now
            last_activity_fp = activity_fp or None
            snapshots = []
            for instance in instances:
                # Only create_download_progress instances carry byte/transfer tasks;
                # apply/migration/spinner Progress instances are ignored here.
                if instance.__class__.__name__ != "DownloadTaskProgress":
                    continue
                snap = _snapshot(instance)
                if snap is not None:
                    snapshots.append(snap)
            if not snapshots:
                prev_instance = None
                prev_completed = None
                speed = 0.0
                continue
            snap = snapshots[0]
            if len(snapshots) > 1:
                # Normally a single progress instance is active. If several
                # overlap, prefer the one reporting the largest active byte work.
                snap = max(snapshots, key=lambda item: (item["total"] - item["completed"], item["completed"]))
            completed = snap["completed"]
            total = snap["total"]
            if network_active:
                if prev_instance == snap["id"] and prev_completed is not None and completed >= prev_completed:
                    dt = max(0.04, now - prev_time)
                    raw = (completed - prev_completed) / dt
                    speed = raw if speed <= 0 else speed * 0.68 + raw * 0.32
                else:
                    speed = 0.0
            else:
                speed = 0.0
            prev_instance = snap["id"]
            prev_completed = completed
            prev_time = now
            if not network_active:
                # A verification/scan phase is not network traffic. Don't let
                # its processed bytes masquerade as download speed.
                speed = 0.0
            speed = round(max(0.0, speed), 1)
            percent = round(max(0.0, min(100.0, (completed * 100.0 / total) if total > 0 else 0.0)), 2)
            fingerprint = (
                snap["id"],
                round(completed),
                round(total),
                round(speed / 1024),
                network_active,
                snap["file"],
            )
            if fingerprint == last_fingerprint and now - last_emit < 0.45:
                continue
            last_emit = now
            last_fingerprint = fingerprint
            emit(
                {
                    "event": "progress",
                    "downloading": bool(network_active),
                    "completed": completed,
                    "total": total,
                    "speed": speed,
                    "percent": percent,
                    "file": snap["file"],
                    "task_count": snap["task_count"],
                    "description": snap["description"],
                    "timestamp_ms": int(time.time() * 1000),
                }
            )
        except Exception:
            # Progress reporting must never take the downloader down.
            time.sleep(0.3)


def main():
    if not _install_hooks():
        return 97
    try:
        # Import after hooks are installed: modules importing download_single_file
        # by value at import time receive the wrapped function.
        from ww_manager.cli import app
    except Exception as exc:
        emit({"event": "bridge-unavailable", "message": f"无法载入 ww-manager CLI：{exc}"})
        return 97

    emit({"event": "bridge-ready", "pid": os.getpid()})
    sys.argv = ["ww"] + ww_args
    code = 0
    try:
        result = app()
        if isinstance(result, int):
            code = result
    except SystemExit as exc:
        if exc.code is None:
            code = 0
        elif isinstance(exc.code, int):
            code = exc.code
        else:
            print(exc.code, file=sys.stderr)
            code = 1
    except KeyboardInterrupt:
        code = 130
    except BaseException:
        traceback.print_exc()
        code = 1
    finally:
        _reporter_stop.set()
        emit({"event": "exit", "code": int(code)})
        try:
            _protocol.flush()
            _protocol.close()
        except Exception:
            pass
        try:
            sys.stdout.flush()
            sys.stderr.flush()
        except Exception:
            pass
    return int(code)


if __name__ == "__main__":
    exit_code = main()
    # Upstream may leave non-daemon helper threads behind on failure paths.
    # All state is already persisted by the CLI, so exit immediately.
    os._exit(exit_code)
