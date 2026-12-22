import type { WallpaperAsset } from './wallpaperTypes';
import { DEFAULT_WALLPAPERS } from './defaultWallpapers';

export type { WallpaperAsset, WallpaperTheme } from './wallpaperTypes';

/*
 * A clone ships three original default scenes. An owner may optionally run
 * scripts/fetch_wallpapers.py to download the game's public artwork for their
 * own local use. That script creates wallpapers.local.ts, which is ignored by
 * Git; Vite and TypeScript both pick it up here when it exists.
 */
const localPacks = import.meta.glob<{ WALLPAPERS: WallpaperAsset[] }>(
  './wallpapers.local.ts',
  { eager: true },
);
const localPack = Object.values(localPacks)[0]?.WALLPAPERS;

export const USING_LOCAL_PACK = Boolean(localPack?.length);
export const WALLPAPERS: WallpaperAsset[] = localPack?.length
  ? localPack
  : DEFAULT_WALLPAPERS;
