/**
 * What a player's booking has been through since it was paid: checked in at the gate, moved to
 * another time, called off by the venue, or cancelled with a refund. Shared by the booking
 * screens; the website has the same file (client/src/utils/bookingMoments.ts).
 */

/** What the QR on an entry pass holds. The venue's scanner also accepts the bare code. */
export const ENTRY_QR_PREFIX = 'turfarena:entry:';
export const entryQrValue = (code: string) => `${ENTRY_QR_PREFIX}${code}`;

/** Check-in opens this long before a game (the server uses the same). */
export const CHECK_IN_OPENS_MINUTES = 60;

type Slot = { startTimeUTC?: string; endTimeUTC?: string } | null | undefined;
type Refund = {
  amountPaise?: number; status?: string; processedAt?: string | null;
  /** Started (when the booking was cancelled), sent to the bank, and the bank's reference. */
  createdAt?: string | null; providerCreatedAt?: string | null; providerRefundId?: string | null;
} | null | undefined;
type Payment = { amount?: number; status?: string; refund?: Refund } | null | undefined;
export type MomentBooking = {
  bookingStatus?: string;
  checkedInAt?: string | null;
  cancelledBy?: 'PLAYER' | 'VENUE' | 'ADMIN' | 'SYSTEM' | null;
  cancelReason?: string | null;
  rescheduleCount?: number;
  movedFromStartUTC?: string | null;
  movedFromCourtName?: string | null;
  bookingGroupId?: string | null;
  slot?: Slot;
  payment?: Payment;
  bookingGroup?: { payment?: Payment } | null;
};

/** The pass can be checked in now: from an hour before the game until it ends. */
export const checkInOpen = (booking: MomentBooking, now: number) => {
  if (booking.bookingStatus !== 'CONFIRMED' || !booking.slot?.startTimeUTC || !booking.slot?.endTimeUTC) return false;
  const start = Date.parse(booking.slot.startTimeUTC);
  return now >= start - CHECK_IN_OPENS_MINUTES * 60_000 && now < Date.parse(booking.slot.endTimeUTC);
};

/**
 * "Gate's open" (design/gate-and-account-moments 34): the player's next game whose check-in has
 * opened and that hasn't started or been checked in yet, unless it was already shown. A pass
 * covering several times counts once (its first time).
 */
export function gateOpenBooking<B extends MomentBooking & { id?: string; bookingCode?: string | null }>(bookings: B[], now: number, shown: string[]): B | null {
  const seen = new Set<string>();
  return bookings
    .filter((b) => b.slot?.startTimeUTC && checkInOpen(b, now) && !b.checkedInAt && Date.parse(b.slot.startTimeUTC) > now)
    .sort((a, b) => Date.parse(a.slot!.startTimeUTC!) - Date.parse(b.slot!.startTimeUTC!))
    .filter((b) => {
      const pass = b.bookingCode || b.id || '';
      if (seen.has(pass)) return false;
      seen.add(pass);
      return !shown.includes(gateOpenKey(b));
    })[0] ?? null;
}

/** What "Gate's open" remembers about a game so it shows once (the pass and its start). */
export const gateOpenKey = (b: { id?: string; bookingCode?: string | null; slot?: Slot }) => `${b.bookingCode || b.id}@${b.slot?.startTimeUTC || ''}`;

export const calledOffByVenue = (booking: MomentBooking) => booking.bookingStatus === 'CANCELLED' && booking.cancelledBy === 'VENUE';

/** The reason the venue gave ("Rain", "Maintenance"), or '' when it says nothing new. */
export const venueReason = (booking: MomentBooking) => {
  const reason = (booking.cancelReason || '').trim();
  return reason && reason !== 'Other' && reason !== 'Cancelled by the venue' ? reason : '';
};

/** The payment of a booking (on the booking, or on its multi-slot checkout). */
const paymentOf = (booking: MomentBooking): Payment => booking.payment || booking.bookingGroup?.payment || null;

export type RefundState = 'none' | 'on-its-way' | 'refunded' | 'delayed';

export type RefundInfo = {
  paid: number;
  refund: number;
  state: RefundState;
  refundedOn: string | null;
  /** When the refund started (the cancel), when TurfArena sent it to the bank, and its reference. */
  startedAt: string | null;
  sentAt: string | null;
  ref: string | null;
};

/** What was paid online for this booking's checkout and what is coming back. */
export function refundOf(booking: MomentBooking): RefundInfo {
  const payment = paymentOf(booking);
  const paid = payment?.status === 'SUCCESS' ? Number(payment.amount || 0) : 0;
  const refund = payment?.refund;
  if (!refund) return { paid, refund: 0, state: 'none', refundedOn: null, startedAt: null, sentAt: null, ref: null };
  const state: RefundState = refund.status === 'PROCESSED' ? 'refunded'
    : refund.status === 'FAILED' || refund.status === 'RECONCILIATION_REQUIRED' ? 'delayed' : 'on-its-way';
  return {
    paid,
    refund: Number(refund.amountPaise || 0) / 100,
    state,
    refundedOn: refund.processedAt || null,
    startedAt: refund.createdAt || null,
    sentAt: refund.providerCreatedAt || (state === 'refunded' ? refund.processedAt || null : null),
    ref: refund.providerRefundId || null,
  };
}

/** Banks usually show a refund within this many working days of it being sent. */
export const BANK_WORKING_DAYS = { from: 5, to: 7 } as const;

const IST_MS = 330 * 60_000;
const DAY_MS = 86_400_000;
const isWorkingDay = (istMidnight: number) => {
  const weekday = new Date(istMidnight).getUTCDay();
  return weekday !== 0 && weekday !== 6;
};
/** India midnight of the day `at` falls on, as a UTC-based number that reads as the India date. */
const istDayOf = (at: number) => Math.floor((at + IST_MS) / DAY_MS) * DAY_MS;

/** The India day `days` working days (Mon–Fri) after `from`, at noon India time. */
export function addWorkingDays(from: number, days: number): number {
  let day = istDayOf(from);
  let left = days;
  while (left > 0) {
    day += DAY_MS;
    if (isWorkingDay(day)) left -= 1;
  }
  return day - IST_MS + 12 * 3_600_000;
}

/** Which working day after `from` it is now (1 on the first working day after it, at least 1). */
export function workingDayNumber(from: number, now: number): number {
  let day = istDayOf(from);
  const today = istDayOf(now);
  let count = 0;
  while (day < today) {
    day += DAY_MS;
    if (isWorkingDay(day)) count += 1;
  }
  return Math.max(1, count);
}

export type TrackStep = { label: string; detail: string; state: 'done' | 'now' | 'next' };

/**
 * Where a refund is, step by step (design 22): cancelled → sent by TurfArena → with your bank →
 * in your account. `when` formats a time for the details. `landed` is true once the bank's usual
 * time has passed; the app can't see the bank account, so it says "should be".
 */
export function refundTrack(info: RefundInfo, now: number, when: (iso: string) => string): { steps: TrackStep[]; expectedBy: number | null; landed: boolean } {
  const sent = info.sentAt ? Date.parse(info.sentAt) : null;
  const from = sent ?? (info.startedAt ? Date.parse(info.startedAt) : now);
  const expectedBy = addWorkingDays(from, BANK_WORKING_DAYS.to);
  const landed = sent !== null && now >= expectedBy;
  const window = `${BANK_WORKING_DAYS.from}–${BANK_WORKING_DAYS.to} working days`;
  const steps: TrackStep[] = [
    { label: 'Booking cancelled', detail: info.startedAt ? when(info.startedAt) : 'Done', state: 'done' },
    sent !== null
      ? { label: 'Refund sent by TurfArena', detail: `${when(info.sentAt!)}${info.ref ? ` · Ref ${info.ref}` : ''}`, state: 'done' }
      : { label: 'Refund sent by TurfArena', detail: 'Sending it to your bank now', state: 'now' },
    sent === null
      ? { label: 'With your bank', detail: `Usually ${window}`, state: 'next' }
      : landed
        ? { label: 'With your bank', detail: 'Done', state: 'done' }
        : { label: 'With your bank', detail: `Day ${Math.min(workingDayNumber(sent, now), BANK_WORKING_DAYS.to)} of ${window}`, state: 'now' },
    { label: 'In your account', detail: landed ? 'Should be there now' : 'Back to how you paid', state: landed ? 'done' : 'next' },
  ];
  return { steps, expectedBy: info.state === 'delayed' ? null : expectedBy, landed };
}

/** The word on a booking row, or null when there's nothing to say (a confirmed game still to come). */
export function bookingRowStatus(booking: MomentBooking, upcoming: boolean): string | null {
  switch (booking.bookingStatus) {
    case 'CANCELLED': return booking.cancelledBy === 'VENUE' ? 'Called off' : 'Cancelled';
    case 'PENDING': return 'Payment pending';
    case 'CONFIRMED':
      if (!upcoming) return 'Played';
      if (booking.checkedInAt) return 'Checked in';
      return booking.rescheduleCount ? 'Moved' : null;
    case undefined: case '': return null;
    default: return booking.bookingStatus.charAt(0) + booking.bookingStatus.slice(1).toLowerCase().replace(/_/g, ' ');
  }
}

/** A booking that is one time on its own (only those can be moved; multi-time ones are cancelled and booked again). */
export const isSingleTime = (booking: { id?: string; bookingGroupId?: string | null }, all: { id?: string; bookingGroupId?: string | null }[]) =>
  !booking.bookingGroupId || all.filter((b) => b.bookingGroupId === booking.bookingGroupId).length <= 1;

/** Minutes and seconds to `target` ("09:12"), hours when long ("2 h 05 m"), or null once passed. */
export function countdown(target: number, now: number): string | null {
  const ms = target - now;
  if (ms <= 0) return null;
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours ? `${hours} h ${pad(minutes)} m` : `${pad(minutes)}:${pad(seconds)}`;
}
