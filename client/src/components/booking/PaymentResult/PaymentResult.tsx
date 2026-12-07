/**
 * The full-screen result after checkout ("payment moments", mobile/design/payment-moments):
 * game on, payment failed, payment cancelled, paid but the hold ran out (refund on its way),
 * and couldn't confirm the payment yet (no signal / hold tight).
 * The app shows the same moments with the same words: mobile/src/components/booking/PaymentResult.tsx.
 */
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle, ArrowRight, Check, Copy, Hourglass, LifeBuoy, Navigation, Pause, RotateCw, ShieldCheck,
  Ticket, UserPlus, WifiOff, X, type LucideIcon,
} from 'lucide-react';
import type BookingDetailsModal from '../BookingDetailsModal/BookingDetailsModal';
import { formatDateLabel } from '../../../utils/formatDate';
import { rupees } from '../../../utils/money';
import { openChat } from '../../../features/chat/openChat';
import { MomentScreen, Steps, type MomentAction, type MomentTone } from '../moments/MomentScreen';
import styles from '../moments/Moment.module.css';

export type PaymentBookingData = NonNullable<React.ComponentProps<typeof BookingDetailsModal>['bookingData']>;

export type PaymentOutcome =
  | { kind: 'success'; data: PaymentBookingData }
  /** The payment didn't go through; the times are still in the player's list. */
  | { kind: 'failed'; amount: number; reason?: string }
  /** The player closed the payment screen. */
  | { kind: 'cancelled'; amount: number }
  /** Paid, but the hold on the times ran out first: the money is refunded automatically. */
  | { kind: 'refunding'; amount: number }
  /** Paid (probably) but the site couldn't confirm it: offline, or the server didn't answer. */
  | { kind: 'unconfirmed'; amount: number; offline: boolean; note?: string };

type Moment = { tone: MomentTone; icon: LucideIcon; ghost: string; chip: string; title: string; body: string };

const courtOf = (data: PaymentBookingData, item?: { courtName?: string; courtType?: string }) =>
  item?.courtName || item?.courtType || data.courtName || data.courtType || 'Court';

/** The words for each moment (the app uses the same). */
const moment = (outcome: PaymentOutcome): Moment => {
  switch (outcome.kind) {
    case 'success': {
      const bookings = outcome.data.bookings || [];
      const where = bookings.length > 1 ? `Your ${bookings.length} times are` : `${courtOf(outcome.data, bookings[0])} is`;
      return {
        tone: 'volt', icon: Check, ghost: 'LOCKED',
        chip: outcome.data.testPayment ? 'Test booking · nothing charged' : 'Payment successful',
        title: 'Game on',
        body: `${where} locked in for your squad. Show your entry pass at the gate when you arrive.`,
      };
    }
    case 'failed':
      return {
        tone: 'red', icon: X, ghost: 'RETRY', chip: 'Payment failed', title: 'Failed',
        body: 'The payment didn\'t go through. Your times are still in your list, so you can try again.',
      };
    case 'cancelled':
      return {
        tone: 'grey', icon: Pause, ghost: 'PAUSED', chip: 'Payment cancelled · nothing charged', title: 'Paused',
        body: 'You left the payment screen, so no money moved. Your times are still in your list.',
      };
    case 'refunding':
      return {
        tone: 'orange', icon: ShieldCheck, ghost: 'SAFE', chip: 'Paid · booking not confirmed', title: 'Covered',
        body: 'Your payment came through after the hold on your times ran out, so the booking couldn\'t be confirmed. Every rupee is coming back. No action needed.',
      };
    case 'unconfirmed':
      return outcome.offline
        ? {
          tone: 'grey', icon: WifiOff, ghost: 'SIGNAL', chip: 'Connection lost · payment unconfirmed', title: 'No signal',
          body: `We couldn't confirm your ${rupees(outcome.amount)} payment. Don't pay again: check again once you're back online.`,
        }
        : {
          tone: 'amber', icon: Hourglass, ghost: 'WAIT', chip: 'Payment processing', title: 'Hold tight',
          body: `We're still confirming your ${rupees(outcome.amount)} payment. Don't pay again.`,
        };
  }
};

interface PaymentResultProps {
  outcome: PaymentOutcome | null;
  onClose: () => void;
  /** Failed or cancelled: pay again for the same times. */
  onRetry: () => void;
  /** Game on: open the booking with its entry pass. */
  onViewPass: () => void;
  /** Couldn't confirm: ask the server again. */
  onCheckAgain: () => void;
  checking?: boolean;
}

const PaymentResult: React.FC<PaymentResultProps> = ({ outcome, onClose, onRetry, onViewPass, onCheckAgain, checking }) => {
  const navigate = useNavigate();
  // A note under the card (e.g. "copied"), for the moment it was made on only.
  const [noticeFor, setNoticeFor] = useState<{ outcome: PaymentOutcome; text: string } | null>(null);
  if (!outcome) return null;
  const notice = noticeFor?.outcome === outcome ? noticeFor.text : '';
  const setNotice = (text: string) => setNoticeFor({ outcome, text });
  const m = moment(outcome);

  const help: MomentAction = { label: 'Get help', icon: LifeBuoy, onClick: () => { onClose(); openChat(); } };
  const myBookings: MomentAction = { label: 'My bookings', icon: Ticket, onClick: () => { onClose(); navigate('/dashboard'); } };

  let primary: MomentAction;
  let secondary: MomentAction[];
  switch (outcome.kind) {
    case 'success': {
      const { data } = outcome;
      const invite = async () => {
        const bookings = data.bookings || [];
        const first = bookings[0] || data;
        const text = `Game at ${data.turfName || 'TurfArena'}${first.timeRange ? `, ${formatDateLabel(first.date)} ${first.timeRange}` : ''}${bookings.length > 1 ? ` (+${bookings.length - 1} more)` : ''}.${data.location ? ` ${data.location}.` : ''}${data.mapsUrl ? ` ${data.mapsUrl}` : ''}`;
        try {
          if (navigator.share) { await navigator.share({ title: `Game at ${data.turfName || 'TurfArena'}`, text }); return; }
          await navigator.clipboard.writeText(text);
          setNotice('Game details copied. Paste them to your squad.');
        } catch (error) {
          if ((error as { name?: string })?.name !== 'AbortError') setNotice('Could not share the game. Please try again.');
        }
      };
      primary = { label: 'View entry pass', icon: ArrowRight, onClick: onViewPass };
      secondary = [
        { label: 'Invite squad', icon: UserPlus, onClick: () => void invite() },
        ...(data.mapsUrl ? [{ label: 'Directions', icon: Navigation, onClick: () => window.open(data.mapsUrl, '_blank', 'noopener,noreferrer') }] : []),
      ];
      break;
    }
    case 'failed':
      primary = { label: `Try again · ${rupees(outcome.amount)}`, icon: RotateCw, onClick: onRetry };
      secondary = [{ label: 'Change times', onClick: onClose }, help];
      break;
    case 'cancelled':
      primary = { label: 'Resume payment', icon: ArrowRight, onClick: onRetry };
      secondary = [{ label: 'Not now', onClick: onClose }];
      break;
    case 'refunding':
      primary = { label: 'See open times', icon: ArrowRight, onClick: onClose };
      secondary = [myBookings, help];
      break;
    case 'unconfirmed':
      primary = { label: 'Check again', icon: RotateCw, onClick: onCheckAgain, busy: checking, busyLabel: 'Checking…' };
      secondary = [myBookings, help];
      break;
  }

  return (
    <MomentScreen tone={m.tone} icon={m.icon} ghost={m.ghost} chip={m.chip} title={m.title} body={m.body} onClose={onClose} primary={primary} secondary={secondary} notice={notice}>
      {outcome.kind === 'success' ? <GameCard data={outcome.data} />
        : outcome.kind === 'refunding' ? (
          <div className={`${styles.card} ${styles.refund}`}>
            <span className={styles.label}>Auto refund</span>
            <strong className={`${styles.bigNumber} ${styles.toneText}`}>{rupees(outcome.amount)}</strong>
            <Steps steps={['Paid', 'Refund started', 'Back in your account']} done={2} />
            <p className={styles.cardNote}>Refunds go back to how you paid. Banks usually take a few working days to show it.</p>
          </div>
        ) : outcome.kind === 'unconfirmed' ? (
          <div className={styles.card}>
            <div className={styles.infoRow}><ShieldCheck size={18} /><div><strong>Your money is tracked</strong><span>If it was taken, it either confirms your booking or comes back to you.</span></div></div>
            <div className={styles.infoRow}><Ticket size={18} /><div><strong>See the result under Bookings</strong><span>It updates on its own, even if you close this screen.</span></div></div>
            {outcome.note && <p className={styles.note} role="status">{outcome.note}</p>}
          </div>
        ) : (
          <div className={styles.card}>
            <div className={styles.amountRow}>
              <span className={styles.label}>{outcome.kind === 'failed' ? 'Amount' : 'To pay'}</span>
              <strong className={styles.bigNumber}>{rupees(outcome.amount)}</strong>
            </div>
            {outcome.kind === 'failed' && outcome.reason && <div className={styles.reason}><AlertCircle size={14} />{outcome.reason}</div>}
            <p className={styles.cardNote}>
              {outcome.kind === 'failed'
                ? 'If your bank took any money, it comes back to you automatically.'
                : 'Your times aren\'t held while you\'re away, so pay soon to keep them.'}
            </p>
          </div>
        )}
    </MomentScreen>
  );
};

/** "Booking ID" with the entry code; click to copy. */
export const CodeChip: React.FC<{ code: string }> = ({ code }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); } catch { /* clipboard blocked: the code stays selectable */ }
  };
  return (
    <div className={styles.codeBlock}>
      <span className={styles.label}>Booking ID</span>
      <button type="button" className={styles.codeChip} onClick={() => void copy()} aria-label={copied ? 'Booking ID copied' : `Copy booking ID ${code}`}>
        {code}{copied ? <Check size={14} /> : <Copy size={14} />}
      </button>
    </div>
  );
};

/** Game on: the booking as a ticket, with what was paid and the entry pass code. */
const GameCard: React.FC<{ data: PaymentBookingData }> = ({ data }) => {
  const bookings = data.bookings || [];
  const isMulti = bookings.length > 1;
  const first = bookings[0] || data;
  const primaryBooking = bookings[0]?.booking || data.booking;
  const codes = isMulti
    ? [...new Set(bookings.map((item) => item.booking?.bookingCode || 'BOOKED'))]
    : [primaryBooking?.bookingCode || (primaryBooking?.id ? String(primaryBooking.id).slice(-8).toUpperCase() : 'BOOKED')];
  const code = codes.length === 1 ? codes[0] : null;
  const title = isMulti ? data.turfName || 'Your booking' : `${data.turfName || 'Your turf'} · ${courtOf(data, bookings[0])}`;
  const sub = !isMulti && (first.bookingType || data.bookingType) === 'HALF' ? 'Half court' : data.location;
  const shown = bookings.slice(0, 3);

  return (
    <div className={styles.card}>
      <div className={styles.cardTop}>
        <div className={styles.cardHead}>
          <div>
            <strong className={styles.cardTitle}>{title}</strong>
            {sub && <span className={styles.cardSub}>{sub}</span>}
          </div>
          <span className={styles.confirmed}>Confirmed</span>
        </div>
        {isMulti ? (
          <div className={styles.times}>
            <span className={styles.label}>{bookings.length} times</span>
            {shown.map((item, index) => (
              <span key={item.booking?.id || index} className={styles.timeLine}>
                {formatDateLabel(item.date)} · {item.timeRange} · {courtOf(data, item)}{item.bookingType === 'HALF' ? ' · Half' : ''}
              </span>
            ))}
            {bookings.length > shown.length && <span className={styles.cardSub}>+{bookings.length - shown.length} more in your entry pass</span>}
          </div>
        ) : (
          <div className={styles.facts}>
            <div><span className={styles.label}>Date</span><strong>{formatDateLabel(first.date) || '—'}</strong></div>
            <div><span className={styles.label}>Time</span><strong>{first.timeRange || '—'}</strong></div>
          </div>
        )}
      </div>
      <div className={styles.tear} aria-hidden="true" />
      <div className={styles.cardBottom}>
        <div>
          <span className={styles.label}>{data.testPayment ? 'Total' : 'Paid'}</span>
          <strong className={styles.bigNumber}>{data.amount != null ? rupees(data.amount) : 'Paid online'}</strong>
          {data.saved?.amount ? <span className={styles.saved}>You saved {rupees(data.saved.amount)}</span> : null}
        </div>
        {code && <CodeChip code={code} />}
      </div>
    </div>
  );
};

export default PaymentResult;
