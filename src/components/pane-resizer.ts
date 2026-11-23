// 三栏分隔条：指针拖拽、键盘微调与本地宽度记忆

import { storageGet, storageSet } from '../core/storage';

export interface PaneResizerOptions {
  min: number;
  max: number;
  storageKey: string;
  ariaLabel: string;
}

export interface PaneResizer {
  destroy(): void;
}

/** 将一个分隔条绑定到目标面板宽度 */
export function attachPaneResizer(
  separator: HTMLElement,
  pane: HTMLElement,
  options: PaneResizerOptions,
): PaneResizer {
  separator.tabIndex = 0;
  separator.setAttribute('role', 'separator');
  separator.setAttribute('aria-orientation', 'vertical');
  separator.setAttribute('aria-label', options.ariaLabel);
  separator.setAttribute('aria-valuemin', String(options.min));
  separator.setAttribute('aria-valuemax', String(options.max));

  let width = readWidth(options);
  let dragging = false;
  let startX = 0;
  let startWidth = width;

  const apply = (next: number): void => {
    width = Math.max(options.min, Math.min(options.max, Math.round(next)));
    pane.style.width = `${width}px`;
    separator.setAttribute('aria-valuenow', String(width));
  };
  apply(width);

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    dragging = true;
    startX = event.clientX;
    startWidth = width;
    separator.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (dragging) apply(startWidth + event.clientX - startX);
  };
  const onPointerUp = (event: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    if (separator.hasPointerCapture(event.pointerId)) {
      separator.releasePointerCapture(event.pointerId);
    }
    storageSet(options.storageKey, String(width));
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    let delta = 0;
    if (event.key === 'ArrowLeft') delta = -1;
    if (event.key === 'ArrowRight') delta = 1;
    if (delta === 0) return;
    event.preventDefault();
    apply(width + delta * (event.shiftKey ? 48 : 16));
    storageSet(options.storageKey, String(width));
  };

  separator.addEventListener('pointerdown', onPointerDown);
  separator.addEventListener('pointermove', onPointerMove);
  separator.addEventListener('pointerup', onPointerUp);
  separator.addEventListener('pointercancel', onPointerUp);
  separator.addEventListener('keydown', onKeyDown);

  return {
    destroy: () => {
      separator.removeEventListener('pointerdown', onPointerDown);
      separator.removeEventListener('pointermove', onPointerMove);
      separator.removeEventListener('pointerup', onPointerUp);
      separator.removeEventListener('pointercancel', onPointerUp);
      separator.removeEventListener('keydown', onKeyDown);
    },
  };
}

function readWidth(options: PaneResizerOptions): number {
  const fallback = options.min === 180 ? 248 : 320;
  const stored = Number(storageGet(options.storageKey));
  if (!Number.isFinite(stored) || stored <= 0) return fallback;
  return Math.max(options.min, Math.min(options.max, stored));
}
