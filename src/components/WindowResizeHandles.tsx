import type { MouseEvent } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauriRuntime } from '../api/demo';

type ResizeDirection =
  | 'East'
  | 'North'
  | 'NorthEast'
  | 'NorthWest'
  | 'South'
  | 'SouthEast'
  | 'SouthWest'
  | 'West';

const HANDLES: Array<{ className: string; direction: ResizeDirection }> = [
  { className: 'n', direction: 'North' },
  { className: 's', direction: 'South' },
  { className: 'e', direction: 'East' },
  { className: 'w', direction: 'West' },
  { className: 'ne', direction: 'NorthEast' },
  { className: 'nw', direction: 'NorthWest' },
  { className: 'se', direction: 'SouthEast' },
  { className: 'sw', direction: 'SouthWest' },
];

export function WindowResizeHandles() {
  if (!isTauriRuntime()) return null;

  const startResize = (direction: ResizeDirection) => (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    void getCurrentWindow().startResizeDragging(direction).catch(() => {});
  };

  return (
    <div className="tide-resize-layer" aria-hidden="true">
      {HANDLES.map(({ className, direction }) => (
        <div
          key={className}
          className={`tide-resize-handle tide-resize-handle--${className}`}
          onMouseDown={startResize(direction)}
        />
      ))}
    </div>
  );
}
