import type { PointerEvent } from 'react';

export function dismissOnBackdropPointerDown(
  event: PointerEvent<HTMLElement>,
  dismiss: () => void,
): void {
  if (event.button === 0 && event.target === event.currentTarget) dismiss();
}
