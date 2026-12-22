"""Read-only probe for the official latest game version of each server.

Run with ww-manager's own Python so proxy settings and the upstream URL
table stay authoritative. This never constructs WGameManager (which can
migrate local state) and never writes to the game directory or ww config.
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor

from ww_manager.base.http import request_json
from ww_manager.config import SERVER_CONFIGS
from ww_manager.game.servers import channel_urls, fetch_channel_info


def fetch_json(url):
    return request_json(url, timeout=5, retries=1, log_errors=False)


def probe(server):
    try:
        info = fetch_channel_info(channel_urls(SERVER_CONFIGS[server]), fetch_json)
        if not isinstance(info, dict):
            return {"ok": False, "version": "", "error": "无法读取官方版本索引"}
        default = info.get("default")
        version = default.get("version") if isinstance(default, dict) else None
        if not isinstance(version, str) or not version.strip():
            return {"ok": False, "version": "", "error": "官方版本索引中没有版本号"}
        return {"ok": True, "version": version.strip(), "error": None}
    except Exception as exc:
        message = f"{type(exc).__name__}: {exc}".strip()
        return {"ok": False, "version": "", "error": message[:240]}


def main():
    servers = ("cn", "bilibili", "global")
    with ThreadPoolExecutor(max_workers=3) as pool:
        values = list(pool.map(probe, servers))
    payload = {"ok": all(item["ok"] for item in values), "error": None}
    payload.update(dict(zip(servers, values)))
    if not payload["ok"]:
        failed = [f"{name}: {item['error']}" for name, item in zip(servers, values) if not item["ok"]]
        payload["error"] = "；".join(failed)
    print(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        sys.stdout.write(json.dumps({"ok": False, "error": f"{type(exc).__name__}: {exc}"}, ensure_ascii=False))
