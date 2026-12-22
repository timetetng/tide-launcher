/** Shared contract for built-in artwork and the optional local wallpaper pack. */
export interface WallpaperTheme {
  ink: string;
  ink1: string;
  ink2: string;
  ink3: string;
  panelRgb: string;
  panelStrongRgb: string;
  accent: string;
  accentRgb: string;
  accentBright: string;
  accentBrightRgb: string;
  accentInk: string;
  mist: string;
  mist2: string;
  mist3: string;
  mistRgb: string;
  mist2Rgb: string;
  mist3Rgb: string;
  gold: string;
  goldRgb: string;
  goldBright: string;
  coral: string;
  coralRgb: string;
  lineRgb: string;
}

export interface WallpaperAsset {
  order: number;
  id: string;
  title: string;
  tab: string;
  file: string;
  sourceUrl: string;
  width: number;
  height: number;
  bytes: number;
  sha256: string;
  /** CSS object-position used when the artwork fills the launcher window. */
  position: string;
  src: string;
  theme: WallpaperTheme;
}
