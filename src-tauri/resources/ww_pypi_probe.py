"""Read-only PyPI version probe for the launcher-managed backend.

Runs with ww-manager's own Python so its URL/proxy helpers stay authoritative.
Only reads https://pypi.org/pypi/ww-manager/json and prints one JSON line.
"""

import json
import sys


def main():
    try:
        from ww_manager.base.http import request_json
        data = request_json("https://pypi.org/pypi/ww-manager/json", timeout=6, retries=1, log_errors=False)
        version = ""
        if isinstance(data, dict):
            info = data.get("info")
            if isinstance(info, dict) and isinstance(info.get("version"), str):
                version = info["version"].strip()
        if version:
            payload = {"ok": True, "version": version, "error": None}
        else:
            payload = {"ok": False, "version": "", "error": "PyPI 响应中没有版本号"}
    except Exception as exc:
        payload = {"ok": False, "version": "", "error": f"{type(exc).__name__}: {exc}"[:240]}
    sys.stdout.write(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        sys.stdout.write(
            json.dumps({"ok": False, "version": "", "error": f"{type(exc).__name__}: {exc}"[:240]}, ensure_ascii=False)
        )
