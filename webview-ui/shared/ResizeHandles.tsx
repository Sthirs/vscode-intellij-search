import type { RefObject } from 'preact';
import type { PopupSize } from '../../src/shared/protocol';

/** Edges and corners that can be dragged. The dialog is centered horizontally and anchored at its top. */
type Edge = 'e' | 'w' | 's' | 'se' | 'sw';

export const MIN_POPUP_SIZE: PopupSize = { width: 400, height: 200 };
/** Space kept free between the dialog and the right/left and bottom edges of the viewport. */
const MARGIN = 16;
const KEY_STEP = 20;

export interface ResizeHandlesProps {
  /** The dialog being resized. */
  target: RefObject<HTMLElement | null>;
  /** Called while resizing with the new size. */
  onResize: (size: PopupSize) => void;
  /** Called on double-click: back to the default size. */
  onReset: () => void;
}

export function clampSize(size: PopupSize, top: number): PopupSize {
  const maxW = Math.max(MIN_POPUP_SIZE.width, window.innerWidth - 2 * MARGIN);
  const maxH = Math.max(MIN_POPUP_SIZE.height, window.innerHeight - top - MARGIN);
  return {
    width: Math.round(Math.min(maxW, Math.max(MIN_POPUP_SIZE.width, size.width))),
    height: Math.round(Math.min(maxH, Math.max(MIN_POPUP_SIZE.height, size.height))),
  };
}

/** Drag handles on the side and bottom edges of a popup, plus a keyboard-operable corner grip. */
export function ResizeHandles({ target, onResize, onReset }: ResizeHandlesProps) {
  const start = (edge: Edge) => (e: PointerEvent) => {
    const el = target.current;
    if (!el || e.button !== 0) return;
    e.preventDefault();
    const rect = el.getBoundingClientRect();
    const x0 = e.clientX;
    const y0 = e.clientY;
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture?.(e.pointerId);
    const move = (ev: PointerEvent) => {
      // Centered horizontally: growing one side grows the other, so the edge follows the pointer.
      const dx = (ev.clientX - x0) * 2;
      const dy = ev.clientY - y0;
      const width = edge === 'e' || edge === 'se' ? rect.width + dx : edge === 'w' || edge === 'sw' ? rect.width - dx : rect.width;
      const height = edge === 's' || edge === 'se' || edge === 'sw' ? rect.height + dy : rect.height;
      onResize(clampSize({ width, height }, rect.top));
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const el = target.current;
    const step = e.shiftKey ? KEY_STEP * 5 : KEY_STEP;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (!el || !delta[e.key]) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = el.getBoundingClientRect();
    const [dw, dh] = delta[e.key];
    onResize(clampSize({ width: rect.width + dw, height: rect.height + dh }, rect.top));
  };

  // mousedown is prevented so the search input keeps focus while dragging.
  const common = (edge: Edge) => ({
    class: `resize-handle resize-${edge}`,
    'data-edge': edge,
    onPointerDown: start(edge),
    onMouseDown: (e: MouseEvent) => e.preventDefault(),
    onDblClick: onReset,
  });

  return (
    <>
      <div {...common('e')} aria-hidden="true" />
      <div {...common('w')} aria-hidden="true" />
      <div {...common('s')} aria-hidden="true" />
      <div {...common('sw')} aria-hidden="true" />
      <button
        {...common('se')}
        type="button"
        aria-label="Resize popup"
        title="Resize: drag, or Arrow keys when focused. Double-click restores the default size."
        onKeyDown={onKeyDown}
      />
    </>
  );
}
