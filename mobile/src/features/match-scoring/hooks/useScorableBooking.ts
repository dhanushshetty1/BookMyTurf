import { useCallback, useEffect, useState } from 'react';
import { bookingService } from '../../../services';
import { isScoringOpen, scorableBookings, type ScorableBooking } from '../eligibility';
import type { MatchBookingInfo } from '../types';

export type BookingCheck =
  | { state: 'checking' }
  | { state: 'ok'; booking: MatchBookingInfo }
  /** Not a confirmed cricket booking of this account, or outside the scoring window. */
  | { state: 'closed' }
  /** Could not reach the server and there are no details to fall back on. */
  | { state: 'error' };

const fromParams = (p: Partial<MatchBookingInfo>): ScorableBooking | null => {
  const start = Date.parse(p.startsAt || '');
  const end = Date.parse(p.endsAt || '');
  if (!p.key || !Number.isFinite(start) || !Number.isFinite(end)) return null;
  return { key: p.key, turfName: p.turfName || 'Turf', courtName: p.courtName || 'Cricket', startsAt: p.startsAt!, endsAt: p.endsAt!, slots: [{ start, end }] };
};

const info = ({ slots: _slots, ...booking }: ScorableBooking): MatchBookingInfo => booking;

/**
 * Confirms with the server that `key` is this account's confirmed cricket booking and
 * that scoring is open. Offline (common at a ground), it trusts the details the Bookings
 * tab passed in, which were checked there.
 */
export function useScorableBooking(enabled: boolean, params: Partial<MatchBookingInfo>) {
  const [check, setCheck] = useState<BookingCheck>({ state: 'checking' });
  const [attempt, setAttempt] = useState(0);
  const { key, turfName, courtName, startsAt, endsAt } = params;

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const fallback = fromParams({ key, turfName, courtName, startsAt, endsAt });
    // The latest page is enough: scoring is only open around a game's own time.
    bookingService.getMine().then(
      (page) => {
        if (!alive) return;
        const found = scorableBookings(Array.isArray(page?.bookings) ? page.bookings : []).find((b) => b.key === key);
        setCheck(found && isScoringOpen(found) ? { state: 'ok', booking: info(found) } : { state: 'closed' });
      },
      () => {
        if (!alive) return;
        if (!fallback) setCheck({ state: 'error' });
        else setCheck(isScoringOpen(fallback) ? { state: 'ok', booking: info(fallback) } : { state: 'closed' });
      },
    );
    return () => { alive = false; };
  }, [enabled, key, turfName, courtName, startsAt, endsAt, attempt]);

  const retry = useCallback(() => { setCheck({ state: 'checking' }); setAttempt((n) => n + 1); }, []);
  return { check, retry };
}
