#!/usr/bin/env python3
"""Fetch the optional wallpaper pack into this working copy, for personal use.

The open-source repository ships three original abstract scenes. The official
game wallpapers are NOT part of its source distribution or its MIT license.
This opt-in helper downloads the images referenced by the metadata catalogue
from their original public URLs, checks every file against the recorded size
and SHA-256, and writes an ignored local catalogue. It does not commit, publish
or redistribute the images.

Usage:
    python scripts/fetch_wallpapers.py
    python scripts/fetch_wallpapers.py --check
    python scripts/fetch_wallpapers.py --from-dir PATH_TO_EXISTING_FOLDER

Requires Python 3.10+ and the standard library only.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "scripts" / "wallpaper-pack.catalog.json"
ASSET_DIR = ROOT / "src" / "assets" / "wallpapers"
OUTPUT = ROOT / "src" / "data" / "wallpapers.local.ts"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def is_valid(path: Path, item: dict) -> bool:
    return (
        path.is_file()
        and path.stat().st_size == item["bytes"]
        and sha256_file(path) == item["sha256"]
    )


def download(item: dict, target: Path) -> None:
    partial = target.with_name(target.name + ".part")
    if partial.exists():
        partial.unlink()
    request = urllib.request.Request(
        item["sourceUrl"],
        headers={"User-Agent": "tide-launcher-personal-wallpaper-fetch/0.7"},
    )
    print(f"Downloading {item['file']} ...", flush=True)
    try:
        with urllib.request.urlopen(request, timeout=90) as response, partial.open("wb") as out:
            shutil.copyfileobj(response, out, length=1024 * 1024)
        if not is_valid(partial, item):
            raise ValueError("size or SHA-256 does not match the catalogue")
        partial.replace(target)
    except (OSError, urllib.error.URLError, ValueError) as exc:
        partial.unlink(missing_ok=True)
        raise RuntimeError(f"{item['file']}: {exc}") from exc


def copy_existing(item: dict, source_dir: Path, target: Path) -> None:
    source = source_dir / item["file"]
    if not is_valid(source, item):
        raise ValueError(f"{source} is missing or does not match the catalogue")
    shutil.copyfile(source, target)
    if not is_valid(target, item):
        raise ValueError(f"copy verification failed for {target}")


def write_catalogue(records: list[dict]) -> None:
    imports = [
        f"import image{i:02d} from '../assets/wallpapers/{item['file']}';"
        for i, item in enumerate(records)
    ]
    rows: list[str] = []
    for i, item in enumerate(records):
        theme = {key: value for key, value in item["theme"].items() if key != "_checks"}
        rows.append(
            "  {\n"
            f"    order: {item['order']},\n"
            f"    id: {json.dumps(item['id'], ensure_ascii=False)},\n"
            f"    title: {json.dumps(item['title'], ensure_ascii=False)},\n"
            f"    tab: {json.dumps(item['tab'], ensure_ascii=False)},\n"
            f"    file: {json.dumps(item['file'])},\n"
            f"    sourceUrl: {json.dumps(item['sourceUrl'])},\n"
            f"    width: {item['width']}, height: {item['height']}, bytes: {item['bytes']},\n"
            f"    sha256: {json.dumps(item['sha256'])},\n"
            f"    position: {json.dumps(item['position'])},\n"
            f"    src: image{i:02d},\n"
            f"    theme: {json.dumps(theme, ensure_ascii=False)},\n"
            "  },"
        )
    text = (
        "/* Generated locally by scripts/fetch_wallpapers.py. DO NOT COMMIT.\n"
        " * This optional personal-use pack is excluded by .gitignore and is not\n"
        " * covered by the repository's MIT license or asset policy. */\n"
        "import type { WallpaperAsset } from './wallpaperTypes';\n"
        + "\n".join(imports)
        + "\n\n"
        + f"export const WALLPAPERS: WallpaperAsset[] = [\n{chr(10).join(rows)}\n];\n"
    )
    OUTPUT.write_text(text, encoding="utf-8", newline="\n")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="verify existing local pack only")
    parser.add_argument(
        "--from-dir",
        type=Path,
        metavar="DIR",
        help="copy already downloaded originals from a folder instead of using the network",
    )
    parser.add_argument("--force", action="store_true", help="replace files that already verify")
    args = parser.parse_args()

    records = json.loads(CATALOG.read_text(encoding="utf-8"))
    ASSET_DIR.mkdir(parents=True, exist_ok=True)
    missing: list[str] = []
    invalid: list[str] = []

    for item in records:
        target = ASSET_DIR / item["file"]
        if is_valid(target, item):
            print(f"OK       {item['file']}")
            continue
        if args.check:
            (invalid if target.exists() else missing).append(item["file"])
            continue
        try:
            if args.from_dir:
                copy_existing(item, args.from_dir.expanduser().resolve(), target)
            else:
                download(item, target)
            print(f"VERIFIED {item['file']}")
        except (OSError, ValueError, RuntimeError) as exc:
            print(f"ERROR    {item['file']}: {exc}", file=sys.stderr)
            invalid.append(item["file"])

    if missing or invalid:
        print(
            f"\nLocal pack incomplete: {len(missing)} missing, {len(invalid)} invalid. "
            "Run again or check network access.",
            file=sys.stderr,
        )
        return 1

    write_catalogue(records)
    print(f"\nLocal wallpaper catalogue ready ({len(records)} images): {OUTPUT.relative_to(ROOT)}")
    if not args.check:
        print("This file and the images are ignored by Git. Restart the dev server if it is running.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
