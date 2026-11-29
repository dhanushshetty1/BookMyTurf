import { useCallback, useEffect, useRef } from 'react';

/** How long taps are ignored after the buttons under the finger change. */
export const SETTLE_MS = 350;

/**
 * Ignores taps for a moment after `contentKey` changes (and after mount). When one
 * picker replaces another in the same place, a double tap would otherwise land on
 * whatever just appeared under the finger.
 */
export function useSettledTap(contentKey: string) {
  const readyAt = useRef(0);
  useEffect(() => { readyAt.current = Date.now() + SETTLE_MS; }, [contentKey]);
  return useCallback(<A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => {
    if (Date.now() >= readyAt.current) fn(...args);
  }, []);
}

/** Lets an action run once: a sheet that records a ball must not record it twice on a double tap. */
export function useOnce() {
  const done = useRef(false);
  return useCallback(<A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => {
    if (done.current) return;
    done.current = true;
    fn(...args);
  }, []);
}
