/**
 * Moments in a booking's life after it is paid (design/payment-moments and design/more-moments):
 * checked in at the gate ("You're in"), moved to another time ("Moved"), called off
 * by the venue ("Called off"), cancelled by the player ("Cancelled"), and the refund after it
 * ("On its way" / "Refunded", or "Held up" when it didn't go through). The website shows the same
 * moments with the same words (client/src/components/booking/moments/BookingMoments.tsx).
 */
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { ArrowDown, ArrowRight, CalendarClock, CalendarPlus, CalendarX2, CloudRain, Copy, History, LifeBuoy, ScanLine, TriangleAlert, Undo2, UserPlus, X } from 'lucide-react-native';
import { colors, space } from '../../ui/theme';
import { useTheme } from '../../ui/useTheme';
import { useNow } from '../../../utils/useNow';
import { formatDayLabel, formatTime, rupees, slotTimeRange } from '../../../utils/format';
import { BANK_WORKING_DAYS, countdown, refundOf, refundTrack, venueReason, type RefundInfo } from '../../../utils/bookingMoments';
import { CodeChip } from '../PaymentResult';
import { BigNumber, CardLabel, CardNote, MOMENT_TONES, MomentCard, MomentScreen, TicketTear, Timeline, cardStyles, type MomentAction } from './MomentScreen';

const courtOf = (booking: any) => `${booking.court?.name || 'your court'}${booking.bookingType === 'HALF' ? ' (half court)' : ''}`;
const when = (booking: any) => `${formatDayLabel(booking.slot?.startTimeUTC)}, ${slotTimeRange(booking.slot)}`;

/** The venue scanned the pass: head in. Counts down to kick-off. */
export const CheckedInMoment: React.FC<{ booking: any; onClose: () => void; onInvite?: () => void }> = ({ booking, onClose, onInvite }) => {
  useTheme();
  const now = useNow(1000);
  const start = Date.parse(booking.slot?.startTimeUTC);
  const left = countdown(start, now);
  const tone = MOMENT_TONES.volt;
  return (
    <MomentScreen
      tone="volt" icon={ScanLine} ghost="GATE"
      chip={`Checked in${booking.checkedInAt ? ` · ${formatTime(booking.checkedInAt)}` : ''}`}
      title="You're in"
      body={left
        ? `Head to ${courtOf(booking)} and warm up: it's all yours from ${formatTime(booking.slot?.startTimeUTC)}.`
        : `Head to ${courtOf(booking)}. Your game is on now.`}
      onClose={onClose}
      primary={{ label: 'Let\'s play', icon: ArrowRight, onPress: onClose }}
      secondary={onInvite ? [{ label: 'Invite squad', icon: UserPlus, onPress: onInvite }] : []}
    >
      <MomentCard>
        <View style={[cardStyles.pad, cardStyles.row]}>
          <View>
            <CardLabel>{left ? 'Kick-off in' : 'Kick-off'}</CardLabel>
            <BigNumber color={tone.ink}>{left || 'On now'}</BigNumber>
          </View>
          <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
            <Text style={cardStyles.title} numberOfLines={1}>{booking.court?.name || 'Court'}</Text>
            <Text style={cardStyles.sub}>{slotTimeRange(booking.slot)}</Text>
          </View>
        </View>
      </MomentCard>
    </MomentScreen>
  );
};

/** The player moved their booking: was → now, nothing extra to pay, same pass. */
export const MovedMoment: React.FC<{ booking: any; onClose: () => void; onViewPass: () => void; onInvite?: () => void; onCalendar?: (() => void) | null }> = ({ booking, onClose, onViewPass, onInvite, onCalendar }) => {
  useTheme();
  const [copied, setCopied] = useState(false);
  const secondary: MomentAction[] = [
    ...(onInvite ? [{ label: 'Tell the squad', icon: UserPlus, onPress: onInvite }] : []),
    ...(onCalendar ? [{ label: 'Add to calendar', icon: CalendarPlus, onPress: onCalendar }] : []),
  ];
  return (
    <MomentScreen
      tone="volt" icon={CalendarClock} ghost="SWAP"
      chip="Booking moved · Rs 0 extra" title="Moved"
      body="Same squad, new kick-off. Your entry pass stays the same."
      onClose={onClose}
      primary={{ label: 'View entry pass', icon: ArrowRight, onPress: onViewPass }}
      secondary={secondary}
    >
      <MomentCard>
        <View style={[cardStyles.pad, { gap: space.sm }]}>
          {booking.movedFromStartUTC ? (
            <View>
              <CardLabel>Was</CardLabel>
              <Text style={[cardStyles.value, cardStyles.struck]}>{formatDayLabel(booking.movedFromStartUTC)} · {formatTime(booking.movedFromStartUTC)}</Text>
              {booking.movedFromCourtName ? <Text style={cardStyles.sub}>{booking.movedFromCourtName}</Text> : null}
            </View>
          ) : null}
          <ArrowDown size={16} color={colors.accent} />
          <View>
            <CardLabel>Now</CardLabel>
            <Text style={[cardStyles.title, { fontSize: 20, marginTop: 4 }]}>{formatDayLabel(booking.slot?.startTimeUTC)} · {formatTime(booking.slot?.startTimeUTC)}</Text>
            <Text style={cardStyles.sub}>{booking.court?.name || 'Court'} · {slotTimeRange(booking.slot)}</Text>
          </View>
        </View>
        <TicketTear />
        <View style={[cardStyles.row, { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16 }]}>
          <View>
            <CardLabel>Price difference</CardLabel>
            <BigNumber>Rs 0</BigNumber>
          </View>
          {booking.bookingCode ? <CodeChip code={booking.bookingCode} copied={copied} onCopy={(code) => { void Clipboard.setStringAsync(code).then(() => setCopied(true)); }} /> : null}
        </View>
      </MomentCard>
    </MomentScreen>
  );
};

/** When a refund should reach the bank account, as a day ("Tue, 22 Dec"). */
const trackOf = (info: RefundInfo, now: number) => refundTrack(info, now, (iso) => `${formatDayLabel(iso)} · ${formatTime(iso)}`);

/** What came back, filled in from the cancel preview while the booking list catches up. */
const refundWithFallback = (booking: any, fallback?: { paid: number; refund: number } | null): RefundInfo => {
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
export const CalledOffMoment: React.FC<{ booking: any; onClose: () => void; onBookAgain: () => void; onHelp: () => void; onTrack?: () => void }> = ({ booking, onClose, onBookAgain, onHelp, onTrack }) => {
  useTheme();
  const now = useNow(60_000);
  const tone = MOMENT_TONES.orange;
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
      primary={{ label: 'Book another time', icon: ArrowRight, onPress: onBookAgain }}
      secondary={[...(refunding && onTrack ? [{ label: 'Track refund', icon: History, onPress: onTrack }] : []), { label: 'Get help', icon: LifeBuoy, onPress: onHelp }]}
    >
      <MomentCard>
        <View style={cardStyles.pad}>
          {reason ? (
            <View>
              <CardLabel>Reason</CardLabel>
              <Text style={cardStyles.value}>{reason}</Text>
            </View>
          ) : null}
          {refunding ? (
            <View style={cardStyles.row}>
              <View>
                <CardLabel>Full refund</CardLabel>
                <BigNumber color={tone.ink}>{rupees(info.refund)}</BigNumber>
              </View>
              {info.state === 'delayed' ? (
                <Text style={[cardStyles.infoTitle, { color: colors.danger }]}>Held up · our team is on it</Text>
              ) : expectedBy ? (
                <View style={{ alignItems: 'flex-end' }}>
                  <CardLabel>Expected by</CardLabel>
                  <Text style={cardStyles.value}>{formatDayLabel(expectedBy)}</Text>
                </View>
              ) : null}
            </View>
          ) : (
            <CardNote>{info.paid > 0 ? 'Your full refund is being set up. It shows here once it starts.' : 'Nothing was charged for this booking.'}</CardNote>
          )}
        </View>
      </MomentCard>
    </MomentScreen>
  );
};

/**
 * Right after the player cancels (design 21): what was paid, any cancellation fee, what comes back,
 * where and by when. Without money coming back: a plain note.
 * `fallback` (from the cancel preview) fills in while the booking list catches up.
 */
export const CancelledMoment: React.FC<{
  booking: any; fallback?: { paid: number; refund: number } | null; onClose: () => void; onBookAgain: () => void; onTrack: () => void; onHelp: () => void;
}> = ({ booking, fallback, onClose, onBookAgain, onTrack, onHelp }) => {
  useTheme();
  const now = useNow(60_000);
  const tone = MOMENT_TONES.cyan;
  const info = refundWithFallback(booking, fallback);
  const { paid, refund } = info;
  const fee = Math.max(0, Math.round((paid - refund) * 100) / 100);
  const primary = { label: 'Book another slot', icon: ArrowRight, onPress: onBookAgain };
  const venue = booking.turf?.name || 'the venue';

  if (refund <= 0) {
    return (
      <MomentScreen
        tone="grey" icon={X} ghost="OFF" chip={paid > 0 ? 'Booking cancelled · no refund' : 'Booking cancelled'} title="Cancelled"
        body={paid > 0
          ? `Your booking at ${venue} on ${when(booking)} is cancelled. It was cancelled too close to the game for a refund.`
          : `Your booking at ${venue} on ${when(booking)} is cancelled. Nothing was charged.`}
        onClose={onClose} primary={primary} secondary={[{ label: 'Get help', icon: LifeBuoy, onPress: onHelp }]}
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
      secondary={[{ label: 'Track refund', icon: History, onPress: onTrack }, { label: 'Get help', icon: LifeBuoy, onPress: onHelp }]}
    >
      <MomentCard>
        <View style={[cardStyles.pad, { gap: space.sm }]}>
          <View style={cardStyles.lineItem}>
            <Text style={[cardStyles.sub, { marginTop: 0 }]}>Booking paid</Text>
            <Text style={cardStyles.infoTitle}>{rupees(paid)}</Text>
          </View>
          {fee > 0 ? (
            <View style={cardStyles.lineItem}>
              <Text style={[cardStyles.sub, { marginTop: 0 }]}>Cancellation fee{feePercent ? ` (${feePercent}%)` : ''}</Text>
              <Text style={[cardStyles.infoTitle, { color: colors.danger }]}>−{rupees(fee)}</Text>
            </View>
          ) : null}
          {ahead > 0 ? <Text style={[cardStyles.sub, { marginTop: 0, fontSize: 12 }]}>Cancelled {aheadText(ahead)} before kick-off.</Text> : null}
        </View>
        <TicketTear />
        <View style={[cardStyles.pad, { paddingTop: 6 }]}>
          <View style={cardStyles.row}>
            <CardLabel>Back to you</CardLabel>
            <BigNumber color={tone.ink}>{rupees(refund)}</BigNumber>
          </View>
          <View style={[cardStyles.row, { alignItems: 'flex-start' }]}>
            <View style={{ flex: 1 }}>
              <CardLabel>Refund to</CardLabel>
              <Text style={cardStyles.value}>How you paid</Text>
            </View>
            <View style={{ flex: 1 }}>
              <CardLabel>Expected by</CardLabel>
              <Text style={cardStyles.value}>{expectedBy ? formatDayLabel(expectedBy) : 'Soon'}</Text>
            </View>
          </View>
          {info.ref ? (
            <View style={[cardStyles.lineItem, { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.md }]}>
              <Text style={[cardStyles.sub, { marginTop: 0 }]}>Refund ref.</Text>
              <Text style={[cardStyles.infoTitle, { letterSpacing: 0.6 }]} selectable>{info.ref}</Text>
            </View>
          ) : null}
        </View>
      </MomentCard>
    </MomentScreen>
  );
};

/**
 * Where the refund of a cancelled booking is (design 22): sent by TurfArena, with the bank,
 * in the account. Shows "Held up" (design 23, adapted) when it didn't go through.
 */
export const RefundMoment: React.FC<{
  booking: any; fallback?: { paid: number; refund: number } | null; onClose: () => void; onBookAgain: () => void; onHelp: () => void;
}> = ({ booking, fallback, onClose, onBookAgain, onHelp }) => {
  useTheme();
  const now = useNow(60_000);
  const [copied, setCopied] = useState(false);
  const info = refundWithFallback(booking, fallback);
  const copyRef: MomentAction[] = info.ref
    ? [{ label: copied ? 'Copied' : 'Copy refund ref.', icon: Copy, onPress: () => { void Clipboard.setStringAsync(info.ref!).then(() => setCopied(true)); } }]
    : [];
  const help: MomentAction = { label: 'Get help', icon: LifeBuoy, onPress: onHelp };

  if (info.state === 'delayed') {
    const red = MOMENT_TONES.red;
    return (
      <MomentScreen
        tone="red" icon={TriangleAlert} ghost="HELD"
        chip={`Refund held up · ${rupees(info.refund)} is safe`} title="Held up"
        body="Your refund didn't reach your bank the first time. The money is safe and our team is sending it again: nothing for you to do."
        onClose={onClose}
        primary={{ ...help, icon: ArrowRight }}
        secondary={[{ label: 'Book another slot', onPress: onBookAgain }, ...copyRef]}
      >
        <MomentCard>
          <View style={cardStyles.pad}>
            <View style={cardStyles.row}>
              <View>
                <CardLabel>Held for you</CardLabel>
                <BigNumber>{rupees(info.refund)}</BigNumber>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={cardStyles.sub}>Status</Text>
                <Text style={[cardStyles.infoTitle, { color: red.ink }]}>Our team is on it</Text>
              </View>
            </View>
            <CardNote>If the UPI ID or bank account you paid with has closed, tap Get help and tell us where to send it instead.</CardNote>
          </View>
        </MomentCard>
      </MomentScreen>
    );
  }

  const tone = MOMENT_TONES.cyan;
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
      primary={{ label: 'Book another slot', icon: ArrowRight, onPress: onBookAgain }}
      secondary={[...copyRef, help]}
    >
      <MomentCard>
        <View style={[cardStyles.pad, cardStyles.row]}>
          <View>
            <CardLabel>Refund amount</CardLabel>
            <BigNumber color={tone.ink}>{rupees(info.refund)}</BigNumber>
          </View>
          {expectedBy && !landed ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={cardStyles.sub}>Expected by</Text>
              <Text style={cardStyles.infoTitle}>{formatDayLabel(expectedBy)}</Text>
            </View>
          ) : null}
        </View>
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: 18, paddingVertical: 16 }}>
          <Timeline steps={steps} ink={tone.ink} />
        </View>
      </MomentCard>
    </MomentScreen>
  );
};
