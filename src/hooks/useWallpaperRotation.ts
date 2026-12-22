import { useCallback, useEffect, useState } from 'react';
import type { WallpaperAsset } from '../data/wallpapers';
import { WALLPAPERS } from '../data/wallpapers';
import { shuffledOrder, WALLPAPER_INTERVAL_MS } from '../lib/tideWallpapers';

export interface WallpaperRotation {
  current: WallpaperAsset;
  previous: WallpaperAsset | null;
  goNext: () => void;
  goPrevious: () => void;
  paused: boolean;
  togglePaused: () => void;
  position: number;
  total: number;
  transitionKey: number;
}

/**
 * Shuffled wallpaper reel. It picks a random order at launch, advances every
 * fifteen seconds, and exposes pause / previous / next controls so the scene
 * never takes control away from the person using the launcher.
 */
export function useWallpaperRotation(intervalMs = WALLPAPER_INTERVAL_MS): WallpaperRotation {
  const [playlist] = useState<number[]>(() => shuffledOrder(WALLPAPERS.length));
  const [cursor, setCursor] = useState(0);
  const [paused, setPaused] = useState(false);

  const goNext = useCallback(() => {
    setCursor((value) => value + 1);
  }, []);
  const goPrevious = useCallback(() => {
    setCursor((value) => (value === 0 ? playlist.length - 1 : value - 1));
  }, [playlist.length]);
  const togglePaused = useCallback(() => setPaused((value) => !value), []);

  useEffect(() => {
    if (paused || WALLPAPERS.length < 2) return;
    const timer = window.setTimeout(goNext, intervalMs);
    return () => window.clearTimeout(timer);
  }, [cursor, intervalMs, paused, goNext]);

  const total = WALLPAPERS.length;
  const normalized = ((cursor % total) + total) % total;
  const previousIndex = playlist[((cursor - 1) % total + total) % total];
  return {
    current: WALLPAPERS[playlist[normalized]],
    previous: cursor > 0 ? WALLPAPERS[previousIndex] : null,
    goNext,
    goPrevious,
    paused,
    togglePaused,
    position: normalized + 1,
    total,
    transitionKey: cursor,
  };
}
