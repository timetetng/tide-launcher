"""Read-only tier overview for the launcher: `ww resource` menu data as JSON.

Runs with ww-manager's own Python so its manifest fetching, proxy handling and
installed-tier rules stay authoritative. Prints exactly one JSON line; every
human-readable upstream line is redirected to stderr.
"""

import json
import sys


def main():
    real_stdout = sys.stdout
    payload = {"ok": False, "rows": [], "error": None}
    try:
        game_dir = sys.argv[1] if len(sys.argv) > 1 else ""
        if not game_dir:
            raise ValueError("缺少游戏目录")
        sys.stdout = sys.stderr
        from pathlib import Path
        from ww_manager.core import WGameManager
        from ww_manager.game.launcher import detect_server

        path = Path(game_dir)
        manager = WGameManager(path, detect_server(path))
        rows = []
        for row in manager.resource_menu_data():
            rows.append(
                {
                    "tier": row.get("tier") or "",
                    "state": row.get("state") or "",
                    "version": row.get("version") or "",
                    "active": bool(row.get("active")),
                    "present": bool(row.get("present")),
                    "installed": bool(row.get("installed")),
                    "totalSize": row.get("total_size"),
                    "downloadSize": row.get("download_size"),
                    "error": row.get("error"),
                }
            )
        payload = {"ok": True, "rows": rows, "error": None}
    except Exception as exc:
        payload["error"] = f"{type(exc).__name__}: {exc}"[:300]
    try:
        real_stdout.write(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        )
        real_stdout.flush()
    except Exception:
        pass


if __name__ == "__main__":
    main()
