import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { turfService } from '../services';
import { mergeDayAvailability } from '../utils/availability';
import { turfResource } from './appData';

/** How often the open booking screen checks the day's times, plus up to `JITTER_MS` so phones spread out. */
const POLL_MS = 30_000;
const JITTER_MS = 5_000;
/** No taps for this long: stop checking until the player touches the screen again. */
const IDLE_MS = 5 * 60_000;

/**
 * Keeps the booking screen's times current so players don't pick a slot someone else just took:
 *
 * - when the screen comes into view, or the app comes back to the front: a full refresh of the
 *   turf if the cached copy is older than its 15 s limit;
 * - while the screen is in view, the app is in front, `enabled` (not paying) and the player
 *   has touched it in the last 5 minutes: the shown day's slots only (`/availability`, a few
 *   KB) every ~30 s, merged into the cached turf. One request at a time; failures are quiet.
 *
 * Call `touch()` on the player's taps; it also keeps checking alive.
 */
export function useLiveAvailability(turfId: string | undefined, date: string | null, enabled: boolean) {
  const lastTouch = useRef(0);
  const dateRef = useRef(date);
  const enabledRef = useRef(enabled);
  useEffect(() => {
    dateRef.current = date;
    enabledRef.current = enabled;
  }, [date, enabled]);

  useFocusEffect(useCallback(() => {
    if (!turfId) return undefined;
    const resource = turfResource(turfId);
    lastTouch.current = Date.now();
    void resource.ensureFresh();

    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let inFlight = false;
    const check = async () => {
      const day = dateRef.current;
      const wanted = enabledRef.current && AppState.currentState === 'active' && Date.now() - lastTouch.current < IDLE_MS;
      if (!wanted || !day || inFlight) return;
      inFlight = true;
      try {
        const fresh = await turfService.getAvailability(turfId, day);
        if (!stopped) resource.mutate((turf) => mergeDayAvailability(turf, fresh));
      } catch { /* the next check, or the full refresh, catches up */ } finally {
        inFlight = false;
      }
    };
    const schedule = () => {
      timer = setTimeout(() => { void check().finally(() => { if (!stopped) schedule(); }); }, POLL_MS + Math.random() * JITTER_MS);
    };
    schedule();

    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      lastTouch.current = Date.now();
      void resource.ensureFresh();
    });
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, [turfId]));

  return { touch: useCallback(() => { lastTouch.current = Date.now(); }, []) };
}
