import React from 'react';
import { Linking, Text, View } from 'react-native';
import { Building2, Calendar, CalendarPlus, CheckCircle2, Clock3, Navigation, LayoutGrid, MapPin, Share2, TicketCheck } from 'lucide-react-native';
import QRCode from 'react-native-qrcode-svg';
import { Badge, Button, Display, KeyValue, Sheet, statusTone } from '../ui';
import { colors, fonts, radius, SLANT, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { bookingActions } from './bookingActions';
import { useNow } from '../../utils/useNow';
import { formatDayLabel, formatTime, rupees } from '../../utils/format';
import { checkInOpen, entryQrValue, refundOf, venueReason } from '../../utils/bookingMoments';
import { useCheckInWatch } from './useCheckInWatch';
import { SavedLine } from '../offers/SavedLine';

export type BookingDetailsData = {
  booking?: any;
  bookings?: { booking?: any; courtName?: string; courtType?: string; date?: string; timeRange?: string; amount?: number; bookingType?: 'FULL' | 'HALF' }[];
  turfName?: string;
  courtName?: string;
  courtType?: string;
  location?: string;
  mapsUrl?: string;
  date?: string;
  timeRange?: string;
  amount?: number;
  bookingType?: 'FULL' | 'HALF';
  testPayment?: boolean;
  /** What an offer took off ("You saved Rs 200 · Weekday mornings"). */
  saved?: { amount: number; title?: string | null } | null;
};

const TITLES: Record<string, { title: string; note: string }> = {
  CONFIRMED: { title: 'Game on.', note: 'Show this QR or code at the gate when you arrive.' },
  CANCELLED: { title: 'Cancelled', note: 'This booking was cancelled.' },
  PENDING: { title: 'Payment pending', note: 'We are waiting for the payment to be confirmed.' },
};

/**
 * The booking pop-up (after paying, and from the Bookings tab): status, entry pass, the
 * booked times, venue and total, then directions and an invite to share. `action` is an
 * extra primary action shown first (e.g. Start match, or Reschedule / Cancel).
 */
export const BookingDetailsSheet: React.FC<{
  visible: boolean; onClose: () => void; data: BookingDetailsData | null; action?: React.ReactNode;
  /** The venue checked this pass in while it was open (the screen turns into "You're in"). */
  onCheckedIn?: (checkedInAt: string) => void;
}> = ({ visible, onClose, data, action, onCheckedIn }) => {
  useTheme();
  const now = useNow();
  const watched = data ? data.bookings?.[0]?.booking || data.booking : null;
  // Around game time an open pass listens for the venue scanning it.
  useCheckInWatch(watched?.id, Boolean(visible && onCheckedIn && watched && !watched.checkedInAt && checkInOpen(watched, now)), (at) => onCheckedIn?.(at));
  if (!data) return null;
  const { bookings, isMulti, primary, codes, sharedPass, status, isConfirmed, bookingType, courtLabel, invite, addToCalendar: addGameToCalendar } = bookingActions(data, now);
  const heading = TITLES[status] ?? { title: status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' '), note: '' };
  const record = watched || {};
  const cancelled = status === 'CANCELLED';
  const refund = cancelled ? refundOf(record) : null;

  return (
    <Sheet visible={visible} onClose={onClose} full>
      {/* Status */}
      <View style={styles.head}>
        <Badge label={status.replace(/_/g, ' ')} tone={isConfirmed ? 'live' : statusTone(status)} />
        <Display size={30} style={{ marginTop: space.sm }}>{cancelled && record.cancelledBy === 'VENUE' ? 'Called off' : heading.title}</Display>
        {cancelled ? (
          <Text style={[type.body, { marginTop: space.xs }]}>
            {record.cancelledBy === 'VENUE'
              ? `The venue called off this game${venueReason(record) ? ` (${venueReason(record)})` : ''}. You get a full refund.`
              : record.cancelledBy === 'PLAYER' ? 'You cancelled this booking.' : heading.note}
            {refund && refund.refund > 0 ? ` Refund ${rupees(refund.refund)}: ${refund.state === 'refunded' ? 'refunded' : refund.state === 'delayed' ? 'delayed, our team is checking it' : 'on its way'}.` : ''}
          </Text>
        ) : heading.note && !isConfirmed ? <Text style={[type.body, { marginTop: space.xs }]}>{heading.note}</Text> : null}
        {record.rescheduleCount && record.movedFromStartUTC ? (
          <Text style={[type.small, { marginTop: space.xs }]}>Moved from {formatDayLabel(record.movedFromStartUTC)}, {formatTime(record.movedFromStartUTC)}{record.movedFromCourtName ? ` · ${record.movedFromCourtName}` : ''}</Text>
        ) : null}
      </View>

      {/* Entry pass */}
      {isConfirmed ? (
        <View style={styles.pass}>
          <View style={styles.passHead}>
            <TicketCheck size={16} color={colors.onAccent} />
            <Text style={styles.passLabel}>{sharedPass ? (isMulti ? `Entry pass · ${bookings.length} slots` : 'Entry pass') : `Entry passes · ${codes.length}`}</Text>
          </View>
          {/* The QR sits on white in both themes so gate scanners can read it. */}
          {sharedPass && codes[0] !== 'BOOKED' ? (
            <View style={styles.qr} accessible accessibilityLabel={`Entry pass QR code for ${codes[0]}`}>
              <QRCode value={entryQrValue(codes[0])} size={164} backgroundColor="#FFFFFF" color="#06140E" quietZone={6} />
            </View>
          ) : null}
          <View style={styles.codes}>
            {codes.map((code, i) => <Text key={`${code}-${i}`} style={styles.passCode} selectable>{code}</Text>)}
          </View>
          {record.checkedInAt ? (
            <View style={styles.checkedIn}>
              <CheckCircle2 size={15} color={colors.onAccent} />
              <Text style={styles.passNote}>Checked in at {formatTime(record.checkedInAt)}</Text>
            </View>
          ) : <Text style={styles.passNote}>{heading.note}</Text>}
        </View>
      ) : null}

      {/* Details */}
      <View style={styles.card}>
        <KeyValue icon={Building2} label="Venue" value={data.turfName || 'Your turf'} />
        {!isMulti ? (
          <>
            <KeyValue icon={LayoutGrid} label="Court" value={`${courtLabel(primary)}${bookingType === 'HALF' ? ' · Half court' : ''}`} />
            <KeyValue icon={Calendar} label="Date" value={formatDayLabel(primary.date) || '—'} />
            <KeyValue icon={Clock3} label="Time" value={primary.timeRange || '—'} />
          </>
        ) : (
          <View style={styles.times}>
            <Text style={type.label}>{bookings.length} times</Text>
            {bookings.map((item, index) => (
              <View key={item.booking?.id || index} style={styles.timeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={type.h3}>{item.timeRange}</Text>
                  <Text style={type.small}>{formatDayLabel(item.date)} · {courtLabel(item)}{item.bookingType === 'HALF' ? ' · Half court' : ''}</Text>
                  {!sharedPass && item.booking?.bookingCode ? <Text style={[type.small, { color: colors.accent }]}>{item.booking.bookingCode}</Text> : null}
                </View>
                <Text style={styles.amount}>{rupees(item.amount)}</Text>
              </View>
            ))}
          </View>
        )}
        {data.location ? <KeyValue icon={MapPin} label="Location" value={data.location} /> : null}
        <View style={styles.totalRow}>
          <Text style={type.label}>Total</Text>
          <Text style={styles.total}>{data.amount != null ? rupees(data.amount) : 'Paid online'}</Text>
        </View>
        <SavedLine amount={data.saved?.amount} title={data.saved?.title} style={{ justifyContent: 'flex-end', paddingBottom: space.sm }} />
        {data.testPayment ? <Text style={[type.small, { color: colors.warning, paddingBottom: space.sm }]}>Test mode: confirmed without collecting payment.</Text> : null}
      </View>

      {/* Actions */}
      <View style={{ gap: space.sm, marginTop: space.lg }}>
        {action}
        <View style={styles.actionRow}>
          {data.mapsUrl ? (
            <Button title="Directions" icon={Navigation} variant="secondary" small style={{ flex: 1 }} onPress={() => Linking.openURL(data.mapsUrl!).catch(() => undefined)} />
          ) : null}
          {addGameToCalendar ? <Button title="Calendar" icon={CalendarPlus} variant="secondary" small style={{ flex: 1 }} onPress={addGameToCalendar} accessibilityLabel="Add to calendar" /> : null}
          {status !== 'CANCELLED' ? <Button title="Invite" icon={Share2} variant="secondary" small style={{ flex: 1 }} onPress={invite} accessibilityLabel="Invite teammates" /> : null}
        </View>
      </View>
    </Sheet>
  );
};

const styles = createStyles(() => ({
  head: { alignItems: 'flex-start', marginBottom: space.lg },
  pass: { backgroundColor: colors.primary, borderRadius: radius.lg, padding: space.lg, marginBottom: space.md },
  passHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  passLabel: { ...type.label, color: colors.onAccent },
  codes: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.sm },
  qr: { alignSelf: 'center', backgroundColor: '#FFFFFF', borderRadius: radius.md, padding: space.sm, marginTop: space.md },
  checkedIn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.sm },
  passCode: { fontFamily: fonts.display, fontSize: 34, letterSpacing: 4, color: colors.onAccent, transform: [{ skewX: SLANT }] },
  passNote: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.onAccent, opacity: 0.8, marginTop: space.sm },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: space.md, paddingTop: space.xs, backgroundColor: colors.bg },
  times: { gap: space.sm, paddingVertical: space.sm },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
  amount: { fontFamily: fonts.display, fontSize: 17, color: colors.ink },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.md, marginTop: space.xs, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: colors.border },
  total: { fontFamily: fonts.display, fontSize: 24, color: colors.accent },
  actionRow: { flexDirection: 'row', gap: space.sm },
}));
