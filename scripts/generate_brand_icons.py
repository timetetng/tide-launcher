#!/usr/bin/env python3
"""Draw the original Tide Launcher app icon and export PNG/ICO sizes.

This is intentionally code-generated artwork: no game logo, character, font
glyph or downloaded image is used. Requires Pillow. Run from the repo root:

    python scripts/generate_brand_icons.py
"""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SIZE = 1024
SCALE = 2


def rgba(hex_color: str, alpha: int = 255) -> tuple[int, int, int, int]:
    value = hex_color.lstrip("#")
    return (int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16), alpha)


def cubic(start, c1, c2, end, count=96):
    points = []
    for i in range(count + 1):
        t = i / count
        u = 1 - t
        x = u**3 * start[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t**3 * end[0]
        y = u**3 * start[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t**3 * end[1]
        points.append((x, y))
    return points


def build() -> Image.Image:
    w = SIZE * SCALE
    # Night-water background gradient, drawn at 2x for clean antialiasing.
    gradient = Image.new("RGBA", (w, w))
    pixels = ImageDraw.Draw(gradient)
    top, bottom = (5, 16, 31), (11, 57, 70)
    for y in range(w):
        t = y / (w - 1)
        eased = t * t * (3 - 2 * t)
        color = tuple(round(top[i] + (bottom[i] - top[i]) * eased) for i in range(3)) + (255,)
        pixels.line([(0, y), (w, y)], fill=color)
    # Deep-blue pool glow behind the emblem.
    glow = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([w * 0.15, w * 0.12, w * 0.87, w * 0.84], fill=rgba("#2b9eb2", 90))
    glow = glow.filter(ImageFilter.GaussianBlur(135 * SCALE))
    gradient = Image.alpha_composite(gradient, glow)

    # Rounded-square mask: the icon stays a clean tile on light/dark desktops.
    mask = Image.new("L", (w, w), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, w - 1], radius=228 * SCALE, fill=255)
    icon = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    icon.paste(gradient, (0, 0), mask)

    def p(x, y):
        return (x * SCALE, y * SCALE)

    # Soft halo and orbital tide lines.
    ornaments = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    od = ImageDraw.Draw(ornaments)
    for radius, alpha, width in [(323, 35, 3), (356, 28, 2)]:
        od.ellipse(
            [p(512 - radius, 458 - radius), p(512 + radius, 458 + radius)],
            outline=rgba("#92e4e3", alpha),
            width=width * SCALE,
        )
    orbit = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    orbit_draw = ImageDraw.Draw(orbit)
    orbit_draw.ellipse(
        [p(116, 326), p(908, 590)],
        outline=rgba("#b9f0e8", 165),
        width=5 * SCALE,
    )
    orbit_draw.ellipse(
        [p(142, 344), p(882, 572)],
        outline=rgba("#e7cb97", 105),
        width=2 * SCALE,
    )
    orbit = orbit.rotate(-24, resample=Image.Resampling.BICUBIC, center=p(512, 458))
    ornaments = Image.alpha_composite(ornaments, orbit)
    icon = Image.alpha_composite(icon, ornaments)

    # A lantern-like four-point north star. The gold gradient runs top to bottom.
    star_poly = [
        p(512, 188), p(565, 382), p(785, 458), p(565, 535),
        p(512, 728), p(459, 535), p(239, 458), p(459, 382),
    ]
    star_mask = Image.new("L", (w, w), 0)
    ImageDraw.Draw(star_mask).polygon(star_poly, fill=255)
    star_fill = Image.new("RGBA", (w, w))
    sf = ImageDraw.Draw(star_fill)
    light, warm = (255, 240, 204), (230, 182, 124)
    for y in range(w):
        t = y / (w - 1)
        color = tuple(round(light[i] + (warm[i] - light[i]) * t) for i in range(3)) + (255,)
        sf.line([(0, y), (w, y)], fill=color)
    icon.paste(star_fill, (0, 0), star_mask)

    # Fine inner sparkle gives the star a jewel-like centre without tiny details.
    details = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    dd = ImageDraw.Draw(details)
    dd.polygon(
        [p(512, 302), p(535, 420), p(651, 458), p(535, 496), p(512, 612), p(489, 496), p(375, 458), p(489, 420)],
        fill=rgba("#fff8e5", 160),
    )
    dd.ellipse([p(720, 393), p(751, 424)], fill=rgba("#f7e9c9", 230))
    dd.ellipse([p(286, 367), p(302, 383)], fill=rgba("#b9f0e8", 210))
    details = details.filter(ImageFilter.GaussianBlur(0.45 * SCALE))
    icon = Image.alpha_composite(icon, details)

    # Three flowing wave crests cradle the star like a small ceremonial boat.
    waves = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    wd = ImageDraw.Draw(waves)
    wave_specs = [
        ([(140, 710), (318, 624), (420, 770), (596, 696), (758, 626), (836, 722), (896, 694)], "#82e0dc", 250, 17),
        ([(126, 800), (322, 718), (474, 838), (640, 774), (778, 718), (852, 792), (906, 774)], "#5cc6cf", 196, 13),
        ([(242, 855), (367, 800), (435, 873), (579, 836), (654, 804), (705, 855), (778, 844)], "#e7cb97", 185, 7),
    ]
    for (coords, color, alpha, width) in wave_specs:
        points = cubic(
            p(*coords[0]), p(*coords[1]), p(*coords[2]), p(*coords[3])
        ) + cubic(
            p(*coords[3]), p(*coords[4]), p(*coords[5]), p(*coords[6])
        )[1:]
        wd.line(points, fill=rgba(color, alpha), width=width * SCALE, joint="curve")
        r = width * SCALE / 2
        for end in (points[0], points[-1]):
            wd.ellipse([end[0] - r, end[1] - r, end[0] + r, end[1] + r], fill=rgba(color, alpha))
    icon = Image.alpha_composite(icon, waves)

    # Very subtle inner rim so the tile feels finished on dark taskbars.
    rim = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim)
    rd.rounded_rectangle(
        [5 * SCALE, 5 * SCALE, (SIZE - 5) * SCALE - 1, (SIZE - 5) * SCALE - 1],
        radius=223 * SCALE,
        outline=rgba("#c6f8f0", 54),
        width=3 * SCALE,
    )
    icon = Image.alpha_composite(icon, rim)
    # Restore the transparent corners after compositing.
    alpha = icon.getchannel("A")
    alpha = Image.composite(alpha, Image.new("L", (w, w), 0), mask)
    icon.putalpha(alpha)
    return icon.resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def main() -> None:
    icon = build()
    targets = [
        (ROOT / "public" / "favicon.png", 512),
        (ROOT / "src-tauri" / "icons" / "icon.png", 1024),
        (ROOT / "src-tauri" / "icons" / "128x128@2x.png", 256),
        (ROOT / "src-tauri" / "icons" / "128x128.png", 128),
        (ROOT / "src-tauri" / "icons" / "32x32.png", 32),
    ]
    for path, size in targets:
        path.parent.mkdir(parents=True, exist_ok=True)
        icon.resize((size, size), Image.Resampling.LANCZOS).save(path, "PNG", optimize=True)
        print(f"wrote {path.relative_to(ROOT)} ({size}px)")
    ico = ROOT / "src-tauri" / "icons" / "icon.ico"
    icon.save(ico, format="ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print(f"wrote {ico.relative_to(ROOT)} (multi-size)")


if __name__ == "__main__":
    main()
