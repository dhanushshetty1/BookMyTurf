import { useEffect, useRef } from 'react';
import { bookingService } from '../services/bookingService';

/** How often an open pass asks whether the venue has checked it in. */
const POLL_MS = 5000;

/**
 * While `active` (the player's pass is open around game time and not checked in yet), asks the
 * server every few seconds whether the venue has scanned it, and calls `onCheckedIn` once it has.
 * Same as the app's useCheckInWatch.
 */
export function useCheckInWatch(bookingId: string | null | undefined, active: boolean, onCheckedIn: (checkedInAt: string) => void) {
  const notify = useRef(onCheckedIn);
  useEffect(() => { notify.current = onCheckedIn; });
  useEffect(() => {
    if (!active || !bookingId) return undefined;
    let stopped = false;
    const ask = async () => {
      try {
        const { checkedInAt } = await bookingService.checkInStatus(bookingId);
        if (checkedInAt && !stopped) { stopped = true; notify.current(checkedInAt); }
      } catch {
        // Offline for a moment: the next tick tries again.
      }
    };
    const timer = window.setInterval(() => { if (!stopped) void ask(); }, POLL_MS);
    void ask();
    return () => { stopped = true; window.clearInterval(timer); };
  }, [bookingId, active]);
}
