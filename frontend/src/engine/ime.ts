import { useRef } from 'react';
import type React from 'react';

/**
 * Safari fires `keydown` right after `compositionend` for the confirming Enter key.
 * This guard keeps an 80ms grace window after compositionend so Japanese IME confirmation
 * never triggers node creation, submission, or accidental deletion.
 */
export function useImeGuard() {
  const composingRef = useRef(false);
  const lastCompositionEndRef = useRef(0);

  const onCompositionStart = () => {
    composingRef.current = true;
  };

  const onCompositionEnd = () => {
    composingRef.current = false;
    lastCompositionEndRef.current = performance.now();
  };

  const isImeEvent = (e: KeyboardEvent | React.KeyboardEvent): boolean => {
    const native = 'nativeEvent' in e ? e.nativeEvent : e;
    if (composingRef.current) return true;
    if (native.isComposing) return true;
    if (native.keyCode === 229) return true;
    if (performance.now() - lastCompositionEndRef.current < 80) return true;
    return false;
  };

  return {
    composingRef,
    onCompositionStart,
    onCompositionEnd,
    isImeEvent,
  };
}

export function isGlobalImeComposing(e: KeyboardEvent): boolean {
  return e.isComposing || e.keyCode === 229;
}
