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
 * never takes control away from the person using the launcher. The reel
 * reshuffles and restarts whenever the pool changes (e.g. after a pack fetch).
 */
export function useWallpaperRotation(
  pool: WallpaperAsset[] = WALLPAPERS,
  intervalMs = WALLPAPER_INTERVAL_MS,
): WallpaperRotation {
  const list = pool.length > 0 ? pool : WALLPAPERS;
  const [playlist, setPlaylist] = useState<number[]>(() => shuffledOrder(list.length));
  const [cursor, setCursor] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setPlaylist(shuffledOrder(list.length));
    setCursor(0);
  }, [list]);

  const goNext = useCallback(() => {
    setCursor((value) => value + 1);
  }, []);
  const goPrevious = useCallback(() => {
    setCursor((value) => (value === 0 ? list.length - 1 : value - 1));
  }, [list.length]);
  const togglePaused = useCallback(() => setPaused((value) => !value), []);

  useEffect(() => {
    if (paused || list.length < 2) return;
    const timer = window.setTimeout(goNext, intervalMs);
    return () => window.clearTimeout(timer);
  }, [cursor, intervalMs, paused, goNext, list.length]);

  const total = list.length;
  const normalized = ((cursor % total) + total) % total;
  const currentOrder = playlist[normalized] ?? normalized;
  const previousOrder = playlist[(((cursor - 1) % total) + total) % total] ?? 0;
  const previousPlaylist = playlist.length === list.length;
  return {
    current: list[currentOrder] ?? list[0],
    previous: cursor > 0 && previousPlaylist ? list[previousOrder] ?? null : null,
    goNext,
    goPrevious,
    paused,
    togglePaused,
    position: normalized + 1,
    total,
    transitionKey: cursor,
  };
}
