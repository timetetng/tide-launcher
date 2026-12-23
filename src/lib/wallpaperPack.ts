import { convertFileSrc } from '@tauri-apps/api/core';
import type { BackgroundImage, WallpaperPackItem } from '../api/types';
import type { WallpaperAsset, WallpaperTheme } from '../data/wallpaperTypes';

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

/** User-picked local images (referenced in place) → rotation-ready assets. */
export function customWallpapers(
  images: BackgroundImage[],
  fallbackTheme: WallpaperTheme,
): WallpaperAsset[] {
  return images.map((image, index) => {
    const title = image.name.replace(/\.[^.]+$/, '') || image.name;
    return {
      order: index + 1,
      id: image.path,
      title,
      tab: '自定义背景',
      file: image.name,
      sourceUrl: '',
      width: 0,
      height: 0,
      bytes: image.size,
      sha256: '',
      position: '50% 50%',
      src: packSrc(image.path),
      theme: fallbackTheme,
    };
  });
}
