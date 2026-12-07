/**
 * Moments in a booking's life after it is paid (mobile/design/payment-moments and
 * mobile/design/more-moments): checked in at the gate ("You're in"), rescheduled ("Moved"), called off by the
 * venue ("Called off"), cancelled by the player ("Cancelled"), and the refund after it ("On its
 * way" / "Refunded", or "Held up" when it didn't go through). The app shows the same moments with the
 * same words (mobile/src/components/booking/moments/BookingMoments.tsx).
 */
import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowRight, CalendarClock, CalendarX2, CloudRain, Copy, DoorOpen, History, LifeBuoy, MapPin, Navigation, QrCode, ScanLine, TriangleAlert, Undo2, UserPlus, X } from 'lucide-react';
import { formatDate, formatDayLabel } from '../../../utils/formatDate';
import { formatTime } from '../../../utils/formatTime';
import { rupees } from '../../../utils/money';
import { BANK_WORKING_DAYS, countdown, refundOf, refundTrack, venueReason, type RefundInfo } from '../../../utils/bookingMoments';
import { CodeChip } from '../PaymentResult/PaymentResult';
import { MomentScreen, Timeline, type MomentAction } from './MomentScreen';
import styles from './Moment.module.css';
import type { PlayerBooking } from '../../../services/bookingService';


const range = (booking: PlayerBooking) => `${formatTime(booking.slot?.startTimeUTC)} – ${formatTime(booking.slot?.endTimeUTC)}`;
const courtOf = (booking: PlayerBooking) => `${booking.court?.name || 'your court'}${booking.bookingType === 'HALF' ? ' (half court)' : ''}`;
const when = (booking: PlayerBooking) => `${formatDate(booking.slot?.startTimeUTC)}, ${range(booking)}`;

/**
 * "Gate's open" (mobile/design/gate-and-account-moments 34): check-in has opened for the next game.
 * Counts down to kick-off; opens the entry pass or directions. Shown once per game.
 */
export const GateOpenMoment: React.FC<{ booking: PlayerBooking; onClose: () => void; onShowPass: () => void }> = ({ booking, onClose, onShowPass }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);
  const left = countdown(Date.parse(booking.slot?.startTimeUTC), now);
  const mapsUrl: string | undefined = booking.turf?.googleMapsUrl ?? undefined;
  return (
    <MomentScreen
      tone="volt" icon={DoorOpen} ghost="GATE"
      chip={`Kick-off ${formatTime(booking.slot?.startTimeUTC)} IST · ${booking.court?.name || 'Court'}`}
      title="Gate's open"
      body="Check-in is open. Show your entry pass at the gate and head straight onto the court."
      onClose={onClose}
      primary={{ label: 'Show entry pass', icon: QrCode, onClick: onShowPass }}
      secondary={mapsUrl ? [{ label: 'Directions', icon: Navigation, onClick: () => window.open(mapsUrl, '_blank', 'noopener,noreferrer') }] : []}
    >
      <div className={styles.card}>
        <div className={`${styles.pad} ${styles.row}`}>
          <div>
            <span className={styles.label}>{left ? 'Kick-off in' : 'Kick-off'}</span>
            <strong className={`${styles.bigNumber} ${styles.toneText}`}>{left || 'Now'}</strong>
          </div>
          <div style={{ textAlign: 'right' }}>
            <strong className={styles.cardTitle}>{courtOf(booking).replace('your court', 'Court')}</strong>
            <span className={styles.cardSub}>{range(booking)} IST</span>
          </div>
        </div>
        <div className={styles.infoRow}>
          <MapPin size={18} aria-hidden="true" />
          <div><strong>{booking.turf?.name || 'Your venue'}</strong>{booking.turf?.location && <span>{booking.turf.location}</span>}</div>
        </div>
      </div>
    </MomentScreen>
  );
};

/** The venue scanned the pass: head in. Counts down to kick-off. */
export const CheckedInMoment: React.FC<{ booking: PlayerBooking; onClose: () => void; onInvite?: () => void }> = ({ booking, onClose, onInvite }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);
  const left = countdown(Date.parse(booking.slot?.startTimeUTC), now);
  return (
    <MomentScreen
      tone="volt" icon={ScanLine} ghost="GATE"
      chip={`Checked in${booking.checkedInAt ? ` · ${formatTime(booking.checkedInAt)}` : ''}`}
      title="You're in"
      body={left
        ? `Head to ${courtOf(booking)} and warm up: it's all yours from ${formatTime(booking.slot?.startTimeUTC)}.`
        : `Head to ${courtOf(booking)}. Your game is on now.`}
      onClose={onClose}
      primary={{ label: 'Let\'s play', icon: ArrowRight, onClick: onClose }}
      secondary={onInvite ? [{ label: 'Invite squad', icon: UserPlus, onClick: onInvite }] : []}
    >
      <div className={styles.card}>
        <div className={`${styles.pad} ${styles.row}`}>
          <div>
            <span className={styles.label}>{left ? 'Kick-off in' : 'Kick-off'}</span>
            <strong className={`${styles.bigNumber} ${styles.toneText}`}>{left || 'On now'}</strong>
          </div>
          <div style={{ textAlign: 'right' }}>
            <strong className={styles.cardTitle}>{booking.court?.name || 'Court'}</strong>
            <span className={styles.cardSub}>{range(booking)}</span>
          </div>
        </div>
      </div>
    </MomentScreen>
  );
};

/** The player rescheduled: was → now, nothing extra to pay, same pass. */
export const MovedMoment: React.FC<{ booking: PlayerBooking; onClose: () => void; onViewPass: () => void; onInvite?: () => void }> = ({ booking, onClose, onViewPass, onInvite }) => {
  const secondary: MomentAction[] = onInvite ? [{ label: 'Tell the squad', icon: UserPlus, onClick: onInvite }] : [];
  return (
    <MomentScreen
      tone="volt" icon={CalendarClock} ghost="SWAP"
      chip="Booking moved · Rs 0 extra" title="Moved"
      body="Same squad, new kick-off. Your entry pass stays the same."
      onClose={onClose}
      primary={{ label: 'View entry pass', icon: ArrowRight, onClick: onViewPass }}
      secondary={secondary}
    >
      <div className={styles.card}>
        <div className={styles.pad} style={{ gap: 8 }}>
          {booking.movedFromStartUTC && (
            <div>
              <span className={styles.label}>Was</span>
              <span className={`${styles.value} ${styles.struck}`}>{formatDate(booking.movedFromStartUTC)} · {formatTime(booking.movedFromStartUTC)}</span>
              {booking.movedFromCourtName && <span className={styles.cardSub}>{booking.movedFromCourtName}</span>}
            </div>
          )}
          <ArrowDown size={16} className={styles.arrow} aria-hidden="true" />
          <div>
            <span className={styles.label}>Now</span>
            <strong className={styles.bigTitle}>{formatDate(booking.slot?.startTimeUTC)} · {formatTime(booking.slot?.startTimeUTC)}</strong>
            <span className={styles.cardSub}>{booking.court?.name || 'Court'} · {range(booking)}</span>
          </div>
        </div>
        <div className={styles.tear} aria-hidden="true" />
        <div className={styles.cardBottom}>
          <div>
            <span className={styles.label}>Price difference</span>
            <strong className={styles.bigNumber}>Rs 0</strong>
          </div>
          {booking.bookingCode && <CodeChip code={booking.bookingCode} />}
        </div>
      </div>
    </MomentScreen>
  );
};

/** Ticks once a minute (for refund days). */
const useMinuteClock = () => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(tick);
  }, []);
  return now;
};

const trackOf = (info: RefundInfo, now: number) => refundTrack(info, now, (iso) => `${formatDayLabel(iso)} · ${formatTime(iso)}`);

/** What came back, filled in from the cancel preview while the booking list catches up. */
const refundWithFallback = (booking: PlayerBooking, fallback?: { paid: number; refund: number } | null): RefundInfo => {
  const known = refundOf(booking);
  return {
    ...known,
    paid: known.paid || fallback?.paid || 0,
    refund: known.refund || fallback?.refund || 0,
    state: known.state === 'none' ? 'on-its-way' : known.state,
  };
};

/** "10 hrs", "2 days", "less than an hour". */
const aheadText = (ms: number) => {
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 48) return `${Math.floor(hours / 24)} days`;
  if (hours >= 1) return `${hours} hr${hours === 1 ? '' : 's'}`;
  return 'less than an hour';
};

/** The venue cancelled the game (rain, maintenance…): full refund, book another time. */
export const CalledOffMoment: React.FC<{ booking: PlayerBooking; onClose: () => void; onBookAgain: () => void; onHelp: () => void; onTrack?: () => void }> = ({ booking, onClose, onBookAgain, onHelp, onTrack }) => {
  const now = useMinuteClock();
  const reason = venueReason(booking);
  const rain = /rain|weather|storm|water/i.test(reason);
  const info = refundOf(booking);
  const { expectedBy } = trackOf(info, now);
  const refunding = info.refund > 0 && info.state !== 'none';
  return (
    <MomentScreen
      tone="orange" icon={rain ? CloudRain : CalendarX2} ghost={rain ? 'RAIN' : 'OFF'}
      chip="Cancelled by venue · no charge to you" title="Called off"
      body={`${booking.turf?.name || 'The venue'} called off your game on ${when(booking)}. Not your call, so you lose nothing.`}
      onClose={onClose}
      primary={{ label: 'Book another time', icon: ArrowRight, onClick: onBookAgain }}
      secondary={[...(refunding && onTrack ? [{ label: 'Track refund', icon: History, onClick: onTrack }] : []), { label: 'Get help', icon: LifeBuoy, onClick: onHelp }]}
    >
      <div className={styles.card}>
        <div className={styles.pad}>
          {reason && <div><span className={styles.label}>Reason</span><span className={styles.value}>{reason}</span></div>}
          {refunding ? (
            <div className={styles.row}>
              <div>
                <span className={styles.label}>Full refund</span>
                <strong className={`${styles.bigNumber} ${styles.toneText}`}>{rupees(info.refund)}</strong>
              </div>
              {info.state === 'delayed'
                ? <span className={styles.danger}>Held up · our team is on it</span>
                : expectedBy && <div className={styles.expected}><span className={styles.label}>Expected by</span><strong>{formatDayLabel(new Date(expectedBy))}</strong></div>}
            </div>
          ) : (
            <p className={styles.cardNote}>{info.paid > 0 ? 'Your full refund is being set up. It shows here once it starts.' : 'Nothing was charged for this booking.'}</p>
          )}
        </div>
      </div>
    </MomentScreen>
  );
};

/**
 * Right after the player cancels (design 21): what was paid, any cancellation fee, what comes back,
 * where and by when. Without money coming back: a plain note.
 * `fallback` (from the cancel preview) fills in while the booking list catches up.
 */
export const CancelledMoment: React.FC<{
  booking: PlayerBooking; fallback?: { paid: number; refund: number } | null; onClose: () => void; onBookAgain: () => void; onTrack: () => void; onHelp: () => void;
}> = ({ booking, fallback, onClose, onBookAgain, onTrack, onHelp }) => {
  const now = useMinuteClock();
  const info = refundWithFallback(booking, fallback);
  const { paid, refund } = info;
  const fee = Math.max(0, Math.round((paid - refund) * 100) / 100);
  const primary: MomentAction = { label: 'Book another slot', icon: ArrowRight, onClick: onBookAgain };
  const venue = booking.turf?.name || 'the venue';

  if (refund <= 0) {
    return (
      <MomentScreen
        tone="grey" icon={X} ghost="OFF" chip={paid > 0 ? 'Booking cancelled · no refund' : 'Booking cancelled'} title="Cancelled"
        body={paid > 0
          ? `Your booking at ${venue} on ${when(booking)} is cancelled. It was cancelled too close to the game for a refund.`
          : `Your booking at ${venue} on ${when(booking)} is cancelled. Nothing was charged.`}
        onClose={onClose} primary={primary} secondary={[{ label: 'Get help', icon: LifeBuoy, onClick: onHelp }]}
      />
    );
  }
  const start = booking.slot?.startTimeUTC;
  const cancelledAt = info.startedAt ? Date.parse(info.startedAt) : now;
  const ahead = start ? Date.parse(start) - cancelledAt : 0;
  const { expectedBy } = trackOf(info, now);
  const feePercent = paid > 0 ? Math.round((fee / paid) * 100) : 0;
  return (
    <MomentScreen
      tone="cyan" icon={CalendarX2} ghost="CANCEL"
      chip={`Booking cancelled · ${rupees(refund)} back to you`}
      title="Cancelled"
      body={`${formatDayLabel(start)} · ${formatTime(start)} on ${courtOf(booking)} is released. Your refund has started: nothing else to do.`}
      onClose={onClose} primary={primary}
      secondary={[{ label: 'Track refund', icon: History, onClick: onTrack }, { label: 'Get help', icon: LifeBuoy, onClick: onHelp }]}
    >
      <div className={styles.card}>
        <div className={styles.pad} style={{ gap: 8 }}>
          <div className={styles.lineItem}><span>Booking paid</span><strong>{rupees(paid)}</strong></div>
          {fee > 0 && <div className={styles.lineItem}><span>Cancellation fee{feePercent ? ` (${feePercent}%)` : ''}</span><span className={styles.fee}>−{rupees(fee)}</span></div>}
          {ahead > 0 && <span className={styles.small}>Cancelled {aheadText(ahead)} before kick-off.</span>}
        </div>
        <div className={styles.tear} aria-hidden="true" />
        <div className={styles.pad} style={{ paddingTop: 6 }}>
          <div className={styles.row}>
            <span className={styles.label}>Back to you</span>
            <strong className={`${styles.bigNumber} ${styles.toneText}`}>{rupees(refund)}</strong>
          </div>
          <div className={styles.split}>
            <div><span className={styles.label}>Refund to</span><span className={styles.value}>How you paid</span></div>
            <div><span className={styles.label}>Expected by</span><span className={styles.value}>{expectedBy ? formatDayLabel(new Date(expectedBy)) : 'Soon'}</span></div>
          </div>
          {info.ref && <div className={styles.refLine}><span>Refund ref.</span><strong>{info.ref}</strong></div>}
        </div>
      </div>
    </MomentScreen>
  );
};

/**
 * Where the refund of a cancelled booking is (design 22): sent by TurfArena, with the bank,
 * in the account. Shows "Held up" (design 23, adapted) when it didn't go through.
 */
export const RefundMoment: React.FC<{
  booking: PlayerBooking; fallback?: { paid: number; refund: number } | null; onClose: () => void; onBookAgain: () => void; onHelp: () => void;
}> = ({ booking, fallback, onClose, onBookAgain, onHelp }) => {
  const now = useMinuteClock();
  const [copied, setCopied] = useState(false);
  const info = refundWithFallback(booking, fallback);
  const copyRef: MomentAction[] = info.ref
    ? [{ label: copied ? 'Copied' : 'Copy refund ref.', icon: Copy, onClick: () => { void navigator.clipboard?.writeText(info.ref!).then(() => setCopied(true)).catch(() => undefined); } }]
    : [];
  const help: MomentAction = { label: 'Get help', icon: LifeBuoy, onClick: onHelp };

  if (info.state === 'delayed') {
    return (
      <MomentScreen
        tone="red" icon={TriangleAlert} ghost="HELD"
        chip={`Refund held up · ${rupees(info.refund)} is safe`} title="Held up"
        body="Your refund didn't reach your bank the first time. The money is safe and our team is sending it again: nothing for you to do."
        onClose={onClose}
        primary={{ ...help, icon: ArrowRight }}
        secondary={[{ label: 'Book another slot', onClick: onBookAgain }, ...copyRef]}
      >
        <div className={styles.card}>
          <div className={styles.pad}>
            <div className={styles.row}>
              <div>
                <span className={styles.label}>Held for you</span>
                <strong className={styles.bigNumber}>{rupees(info.refund)}</strong>
              </div>
              <div className={styles.expected}><span>Status</span><strong className={styles.toneText}>Our team is on it</strong></div>
            </div>
            <p className={styles.cardNote}>If the UPI ID or bank account you paid with has closed, tap Get help and tell us where to send it instead.</p>
          </div>
        </div>
      </MomentScreen>
    );
  }

  const { steps, expectedBy, landed } = trackOf(info, now);
  const window = `${BANK_WORKING_DAYS.from}–${BANK_WORKING_DAYS.to} working days`;
  return (
    <MomentScreen
      tone="cyan" icon={landed ? Undo2 : History} ghost="BANK"
      chip={landed ? `Refund complete · ${rupees(info.refund)}` : `Refund in progress · ${rupees(info.refund)}`}
      title={landed ? 'Refunded' : 'On its way'}
      body={landed
        ? `${rupees(info.refund)} went back to how you paid. Can't see it? ${info.ref ? 'Give your bank the refund ref.' : 'Tap Get help.'}`
        : info.sentAt
          ? `Your bank is processing it. Most refunds land in ${window}.`
          : `We're sending it to your bank now. Most refunds land in ${window} after that.`}
      onClose={onClose}
      primary={{ label: 'Book another slot', icon: ArrowRight, onClick: onBookAgain }}
      secondary={[...copyRef, help]}
    >
      <div className={styles.card}>
        <div className={`${styles.pad} ${styles.row}`}>
          <div>
            <span className={styles.label}>Refund amount</span>
            <strong className={`${styles.bigNumber} ${styles.toneText}`}>{rupees(info.refund)}</strong>
          </div>
          {expectedBy && !landed && <div className={styles.expected}><span>Expected by</span><strong>{formatDayLabel(new Date(expectedBy))}</strong></div>}
        </div>
        <Timeline steps={steps} />
      </div>
    </MomentScreen>
  );
};
