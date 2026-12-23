import { convertFileSrc } from '@tauri-apps/api/core';
import type { WallpaperPackItem } from '../api/types';
import type { WallpaperAsset } from '../data/wallpaperTypes';

function packSrc(path: string): string {
  try {
    return convertFileSrc(path);
  } catch {
    return path;
  }
}

/** Installed wallpaper-pack items → rotation-ready assets (empty when none). */
export function packWallpapers(items: WallpaperPackItem[]): WallpaperAsset[] {
  return items
    .filter((item) => item.installed)
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((item) => ({
      order: item.order,
      id: item.id,
      title: item.title,
      tab: item.tab,
      file: item.file,
      sourceUrl: item.sourceUrl,
      width: item.width,
      height: item.height,
      bytes: item.bytes,
      sha256: item.sha256,
      position: item.position || 'center',
      src: packSrc(item.path),
      theme: item.theme,
    }));
}
