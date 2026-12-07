/**
 * The full-screen result after checkout ("payment moments", design/payment-moments):
 * game on, payment failed, payment cancelled, paid but the hold ran out (refund on its way),
 * and couldn't confirm the payment yet (no signal / hold tight).
 * The website shows the same moments with the same words: client/src/components/booking/PaymentResult.
 */
import React, { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import {
  AlertCircle, ArrowRight, CalendarPlus, Check, Copy, Hourglass, LifeBuoy, Navigation, Pause, RotateCw, ShieldCheck,
  Ticket, UserPlus, WifiOff, X, type LucideIcon,
} from 'lucide-react-native';
import { colors, space } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { useNow } from '../../utils/useNow';
import { formatDayLabel, rupees } from '../../utils/format';
import { bookingActions } from './bookingActions';
import type { BookingDetailsData } from './BookingDetailsSheet';
import {
  BigNumber, CardLabel, CardNote, InfoRow, MOMENT_TONES, MomentCard, MomentScreen, Steps, TicketTear, cardStyles,
  type MomentAction, type MomentTone,
} from './moments/MomentScreen';

export type PaymentOutcome =
  | { kind: 'success'; data: BookingDetailsData }
  /** The payment didn't go through; the times are still in the player's list. */
  | { kind: 'failed'; amount: number; reason?: string }
  /** The player closed the payment screen. */
  | { kind: 'cancelled'; amount: number }
  /** Paid, but the hold on the times ran out first: the money is refunded automatically. */
  | { kind: 'refunding'; amount: number }
  /** Paid (probably) but the app couldn't confirm it: offline, or the server didn't answer. */
  | { kind: 'unconfirmed'; amount: number; offline: boolean; note?: string };

type Moment = { tone: MomentTone; icon: LucideIcon; ghost: string; chip: string; title: string; body: string };

/** The words for each moment (the website uses the same). */
const moment = (outcome: PaymentOutcome, details?: ReturnType<typeof bookingActions>): Moment => {
  switch (outcome.kind) {
    case 'success': {
      const d = details!;
      const where = d.isMulti ? `Your ${d.bookings.length} times are` : `${d.courtLabel(d.primary)} is`;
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

type Props = {
  outcome: PaymentOutcome | null;
  onClose: () => void;
  /** Failed or cancelled: pay again for the same times. */
  onRetry: () => void;
  /** Game on: open the booking with its entry pass. */
  onViewPass: () => void;
  /** Couldn't confirm: ask the server again. */
  onCheckAgain: () => void;
  checking?: boolean;
};

export const PaymentResult: React.FC<Props> = ({ outcome, onClose, onRetry, onViewPass, onCheckAgain, checking }) => {
  useTheme();
  const router = useRouter();
  const now = useNow();
  const [copied, setCopied] = useState(false);
  if (!outcome) return null;

  const details = outcome.kind === 'success' ? bookingActions(outcome.data, now) : undefined;
  const m = moment(outcome, details);
  const tone = MOMENT_TONES[m.tone];
  const leave = (path: '/chat' | '/account') => { onClose(); router.push(path); };
  const help: MomentAction = { label: 'Get help', icon: LifeBuoy, onPress: () => leave('/chat') };
  const myBookings: MomentAction = { label: 'My bookings', icon: Ticket, onPress: () => leave('/account') };

  let primary: MomentAction;
  let secondary: MomentAction[];
  switch (outcome.kind) {
    case 'success': {
      primary = { label: 'View entry pass', icon: ArrowRight, onPress: onViewPass };
      const mapsUrl = outcome.data.mapsUrl;
      secondary = [
        { label: 'Invite squad', icon: UserPlus, onPress: details!.invite },
        details!.addToCalendar
          ? { label: 'Add to calendar', icon: CalendarPlus, onPress: details!.addToCalendar }
          : mapsUrl ? { label: 'Directions', icon: Navigation, onPress: () => { void Linking.openURL(mapsUrl).catch(() => undefined); } } : null,
      ].filter((b): b is NonNullable<typeof b> => Boolean(b));
      break;
    }
    case 'failed':
      primary = { label: `Try again · ${rupees(outcome.amount)}`, icon: RotateCw, onPress: onRetry };
      secondary = [{ label: 'Change times', onPress: onClose }, help];
      break;
    case 'cancelled':
      primary = { label: 'Resume payment', icon: ArrowRight, onPress: onRetry };
      secondary = [{ label: 'Not now', onPress: onClose }];
      break;
    case 'refunding':
      primary = { label: 'See open times', icon: ArrowRight, onPress: onClose };
      secondary = [myBookings, help];
      break;
    case 'unconfirmed':
      primary = { label: 'Check again', icon: RotateCw, onPress: onCheckAgain, loading: checking, loadingLabel: 'Checking…' };
      secondary = [myBookings, help];
      break;
  }

  return (
    <MomentScreen tone={m.tone} icon={m.icon} ghost={m.ghost} chip={m.chip} title={m.title} body={m.body} onClose={onClose} primary={primary} secondary={secondary}>
      {outcome.kind === 'success' ? (
        <GameCard data={outcome.data} details={details!} copied={copied} onCopy={(code) => { void Clipboard.setStringAsync(code).then(() => setCopied(true)); }} />
      ) : outcome.kind === 'refunding' ? (
        <MomentCard>
          <View style={cardStyles.pad}>
            <View>
              <CardLabel>Auto refund</CardLabel>
              <BigNumber color={tone.ink}>{rupees(outcome.amount)}</BigNumber>
            </View>
            <Steps steps={['Paid', 'Refund started', 'Back in your account']} done={2} fill={tone.fill} />
            <CardNote>Refunds go back to how you paid. Banks usually take a few working days to show it.</CardNote>
          </View>
        </MomentCard>
      ) : outcome.kind === 'unconfirmed' ? (
        <MomentCard>
          <InfoRow icon={ShieldCheck} title="Your money is tracked" text="If it was taken, it either confirms your booking or comes back to you." />
          <InfoRow icon={Ticket} title="See the result under Bookings" text="It updates on its own, even if you close this screen." last />
          {outcome.note ? <View style={{ paddingHorizontal: 18, paddingBottom: 14 }}><CardNote color={tone.ink}>{outcome.note}</CardNote></View> : null}
        </MomentCard>
      ) : (
        <MomentCard>
          <View style={cardStyles.pad}>
            <View style={cardStyles.row}>
              <CardLabel>{outcome.kind === 'failed' ? 'Amount' : 'To pay'}</CardLabel>
              <BigNumber>{rupees(outcome.amount)}</BigNumber>
            </View>
            {outcome.kind === 'failed' && outcome.reason ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border }}>
                <AlertCircle size={14} color={colors.muted} />
                <Text style={[cardStyles.sub, { marginTop: 0, flex: 1 }]}>{outcome.reason}</Text>
              </View>
            ) : null}
            <CardNote>
              {outcome.kind === 'failed'
                ? 'If your bank took any money, it comes back to you automatically.'
                : 'Your times aren\'t held while you\'re away, so pay soon to keep them.'}
            </CardNote>
          </View>
        </MomentCard>
      )}
    </MomentScreen>
  );
};

/** Game on: the booking as a ticket, with what was paid and the entry pass code. */
const GameCard: React.FC<{ data: BookingDetailsData; details: ReturnType<typeof bookingActions>; copied: boolean; onCopy: (code: string) => void }> = ({ data, details, copied, onCopy }) => {
  const { bookings, isMulti, primary, codes, sharedPass, bookingType, courtLabel } = details;
  const title = isMulti ? data.turfName || 'Your booking' : `${data.turfName || 'Your turf'} · ${courtLabel(primary)}`;
  const sub = isMulti ? data.location : bookingType === 'HALF' ? 'Half court' : data.location;
  const code = sharedPass ? codes[0] : null;
  const shown = bookings.slice(0, 3);
  return (
    <MomentCard>
      <View style={[cardStyles.pad, { paddingBottom: 14 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Text style={cardStyles.title} numberOfLines={2}>{title}</Text>
            {sub ? <Text style={cardStyles.sub} numberOfLines={1}>{sub}</Text> : null}
          </View>
          <View style={cardStyles.badge}><Text style={cardStyles.badgeText}>Confirmed</Text></View>
        </View>
        {isMulti ? (
          <View style={{ gap: 6 }}>
            <CardLabel>{bookings.length} times</CardLabel>
            {shown.map((item, i) => (
              <Text key={item.booking?.id || i} style={[cardStyles.value, { marginTop: 0, fontSize: 14 }]} numberOfLines={1}>
                {formatDayLabel(item.date)} · {item.timeRange} · {courtLabel(item)}{item.bookingType === 'HALF' ? ' · Half' : ''}
              </Text>
            ))}
            {bookings.length > shown.length ? <Text style={cardStyles.sub}>+{bookings.length - shown.length} more in your entry pass</Text> : null}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ flex: 1 }}><CardLabel>Date</CardLabel><Text style={cardStyles.value}>{formatDayLabel(primary.date) || '—'}</Text></View>
            <View style={{ flex: 2 }}><CardLabel>Time</CardLabel><Text style={cardStyles.value}>{primary.timeRange || '—'}</Text></View>
          </View>
        )}
      </View>
      <TicketTear />
      <View style={[cardStyles.row, { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16 }]}>
        <View style={{ flexShrink: 1 }}>
          <CardLabel>{data.testPayment ? 'Total' : 'Paid'}</CardLabel>
          <BigNumber>{data.amount != null ? rupees(data.amount) : 'Paid online'}</BigNumber>
          {data.saved?.amount ? <Text style={[cardStyles.sub, { color: colors.accent }]}>You saved {rupees(data.saved.amount)}</Text> : null}
        </View>
        {code ? <CodeChip code={code} copied={copied} onCopy={onCopy} /> : null}
      </View>
    </MomentCard>
  );
};

/** "Booking ID" with the entry code; tap to copy. */
export const CodeChip: React.FC<{ code: string; copied: boolean; onCopy: (code: string) => void }> = ({ code, copied, onCopy }) => (
  <View style={{ alignItems: 'flex-end' }}>
    <CardLabel>Booking ID</CardLabel>
    <Pressable accessibilityRole="button" accessibilityLabel={copied ? 'Booking ID copied' : `Copy booking ID ${code}`} onPress={() => onCopy(code)} style={cardStyles.codeChip}>
      <Text style={cardStyles.codeText} selectable>{code}</Text>
      {copied ? <Check size={14} color={colors.accent} /> : <Copy size={14} color={colors.muted} />}
    </Pressable>
  </View>
);
