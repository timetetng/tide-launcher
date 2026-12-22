import type { WallpaperAsset } from '../data/wallpapers';

/**
 * Two-slot artwork stage: the incoming wallpaper dissolves over the previous
 * one, so the reel never flashes an empty track. Every supplied wallpaper has
 * a crop position chosen for the desktop frame; the stage veil keeps the dark
 * instrument corners readable without covering the centre of the scene.
 */
interface FullBleedBackdropProps {
  current: WallpaperAsset;
  previous: WallpaperAsset | null;
  transitionKey: number;
}

export function FullBleedBackdrop({ current, previous, transitionKey }: FullBleedBackdropProps) {
  return (
    <figure
      className="tide-backdrop"
      aria-hidden="true"
      data-wallpaper-id={current.id}
      data-wallpaper-title={`${current.title} · ${current.tab}`}
    >
      {previous && (
        <img
          key={`previous-${previous.id}`}
          className="tide-backdrop__image is-previous"
          src={previous.src}
          alt=""
          draggable={false}
          decoding="async"
          style={{ objectPosition: previous.position }}
        />
      )}
      <img
        key={`current-${current.id}-${transitionKey}`}
        className="tide-backdrop__image is-current"
        src={current.src}
        alt=""
        draggable={false}
        decoding="async"
        style={{ objectPosition: current.position }}
      />
      <div className="tide-backdrop__veil" />
    </figure>
  );
}
