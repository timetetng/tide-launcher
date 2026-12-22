import type { CSSProperties } from 'react';
import type { WallpaperTheme } from '../data/wallpapers';

/** Each wallpaper holds for fifteen seconds before the shuffled reel moves on. */
export const WALLPAPER_INTERVAL_MS = 15_000;

export type WallpaperStyle = CSSProperties & Record<`--${string}`, string>;

function randomInt(max: number): number {
  if (max <= 1) return 0;
  if (typeof globalThis.crypto !== 'undefined' && 'getRandomValues' in globalThis.crypto) {
    const buffer = new Uint32Array(1);
    const limit = Math.floor(0x1_0000_0000 / max) * max;
    do {
      globalThis.crypto.getRandomValues(buffer);
    } while (buffer[0] >= limit);
    return buffer[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * A full-deck shuffle (Fisher–Yates): the launch reel is random, every
 * wallpaper appears once per cycle, and repeats only occur at cycle end.
 */
export function shuffledOrder(length: number): number[] {
  const order = Array.from({ length }, (_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const swap = randomInt(index + 1);
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  return order;
}

/**
 * Convert one analysed wallpaper palette into the CSS variables consumed by
 * the stage, rail, helm, popovers, and modal tool dialogs. Palette values are
 * generated from the image itself; the accompanying contrast checks live in
 * scripts/check-wallpapers.mjs.
 */
export function wallpaperStyle(theme: WallpaperTheme): WallpaperStyle {
  return {
    '--ink': theme.ink,
    '--ink-1': theme.ink1,
    '--ink-2': theme.ink2,
    '--ink-3': theme.ink3,
    '--panel-rgb': theme.panelRgb,
    '--panel-strong-rgb': theme.panelStrongRgb,
    '--tide': theme.accent,
    '--tide-rgb': theme.accentRgb,
    '--tide-bright': theme.accentBright,
    '--tide-bright-rgb': theme.accentBrightRgb,
    '--tide-ink': theme.accentInk,
    '--mist': theme.mist,
    '--mist-2': theme.mist2,
    '--mist-3': theme.mist3,
    '--mist-rgb': theme.mistRgb,
    '--mist-2-rgb': theme.mist2Rgb,
    '--mist-3-rgb': theme.mist3Rgb,
    '--brass': theme.gold,
    '--brass-rgb': theme.goldRgb,
    '--brass-bright': theme.goldBright,
    '--coral': theme.coral,
    '--coral-rgb': theme.coralRgb,
    '--line-rgb': theme.lineRgb,
  };
}
