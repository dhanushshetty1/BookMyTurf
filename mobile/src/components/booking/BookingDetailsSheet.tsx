import React from 'react';
import { Linking, Share, Text, View } from 'react-native';
import { Building2, Calendar, CalendarPlus, Clock3, Navigation, LayoutGrid, MapPin, Share2, TicketCheck } from 'lucide-react-native';
import { Badge, Button, Display, KeyValue, Sheet, statusTone } from '../ui';
import { colors, fonts, radius, SLANT, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { calendarSpan, inviteMessage } from '../../utils/bookings';
import { addToCalendar } from './addToCalendar';
import { useNow } from '../../utils/useNow';
import { formatDayLabel, rupees, toIsoDateKey } from '../../utils/format';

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
};

const TITLES: Record<string, { title: string; note: string }> = {
  CONFIRMED: { title: 'Game on.', note: 'Show the entry pass at the venue when you arrive.' },
  CANCELLED: { title: 'Cancelled', note: 'This booking was cancelled.' },
  PENDING: { title: 'Payment pending', note: 'We are waiting for the payment to be confirmed.' },
};

/**
 * The booking pop-up (after paying, and from the Bookings tab): status, entry pass, the
 * booked times, venue and total, then directions and an invite to share. `action` is an
 * extra primary action shown first (e.g. Start match, or Reschedule / Cancel).
 */
export const BookingDetailsSheet: React.FC<{ visible: boolean; onClose: () => void; data: BookingDetailsData | null; action?: React.ReactNode }> = ({ visible, onClose, data, action }) => {
  useTheme();
  const now = useNow();
  if (!data) return null;
  const bookings = data.bookings || [];
  const isMulti = bookings.length > 1;
  const primaryBooking = bookings[0]?.booking || data.booking;
  const primary = bookings[0] || data;
  const singleCode = primaryBooking?.bookingCode || (primaryBooking?.id ? String(primaryBooking.id).slice(-8).toUpperCase() : 'BOOKED');
  // A multi-slot booking shares one entry pass; older bookings may still carry one code per slot.
  const codes = isMulti ? [...new Set(bookings.map((b) => b.booking?.bookingCode || 'BOOKED'))] : [singleCode];
  const sharedPass = codes.length === 1;
  const status: string = primaryBooking?.bookingStatus || 'CONFIRMED';
  const isConfirmed = status === 'CONFIRMED';
  const heading = TITLES[status] ?? { title: status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' '), note: '' };
  const bookingType = primary.bookingType || data.bookingType;
  const courtLabel = (item: { courtName?: string; courtType?: string }) => item.courtName || item.courtType || data.courtName || data.courtType || 'Court';

  const invite = () => Share.share({
    title: `Game at ${data.turfName || 'TurfArena'}`,
    message: inviteMessage({
      venue: data.turfName || 'the turf',
      location: data.location,
      mapsUrl: data.mapsUrl,
      times: (isMulti ? bookings : [primary]).map((item) => ({
        day: formatDayLabel(item.date), time: item.timeRange, court: courtLabel(item), half: item.bookingType === 'HALF',
      })),
      // Only a confirmed booking's pass gets people in.
      pass: isConfirmed && sharedPass ? codes[0] : null,
    }),
  }).catch(() => undefined);

  // Add to calendar: a confirmed game still to come.
  const span = isConfirmed ? calendarSpan((isMulti ? bookings.map((b) => b.booking?.slot) : [primaryBooking?.slot]).filter(Boolean), toIsoDateKey) : null;
  const canAddToCalendar = Boolean(span && span.start.getTime() > now);
  const addGameToCalendar = () => {
    if (!span) return;
    const court = isMulti ? `${bookings.length} slots` : `${courtLabel(primary)}${bookingType === 'HALF' ? ' · Half court' : ''}`;
    void addToCalendar({
      title: `Game at ${data.turfName || 'the turf'}`,
      start: span.start,
      end: span.end,
      location: data.location,
      notes: [court, sharedPass ? `Entry pass: ${codes[0]}` : '', data.mapsUrl || ''].filter(Boolean).join('\n'),
    });
  };

  return (
    <Sheet visible={visible} onClose={onClose} full>
      {/* Status */}
      <View style={styles.head}>
        <Badge label={status.replace(/_/g, ' ')} tone={isConfirmed ? 'live' : statusTone(status)} />
        <Display size={30} style={{ marginTop: space.sm }}>{heading.title}</Display>
        {heading.note && !isConfirmed ? <Text style={[type.body, { marginTop: space.xs }]}>{heading.note}</Text> : null}
      </View>

      {/* Entry pass */}
      {isConfirmed ? (
        <View style={styles.pass}>
          <View style={styles.passHead}>
            <TicketCheck size={16} color={colors.onAccent} />
            <Text style={styles.passLabel}>{sharedPass ? (isMulti ? `Entry pass · ${bookings.length} slots` : 'Entry pass') : `Entry passes · ${codes.length}`}</Text>
          </View>
          <View style={styles.codes}>
            {codes.map((code, i) => <Text key={`${code}-${i}`} style={styles.passCode} selectable>{code}</Text>)}
          </View>
          <Text style={styles.passNote}>{heading.note}</Text>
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
        {data.testPayment ? <Text style={[type.small, { color: colors.warning, paddingBottom: space.sm }]}>Test mode: confirmed without collecting payment.</Text> : null}
      </View>

      {/* Actions */}
      <View style={{ gap: space.sm, marginTop: space.lg }}>
        {action}
        <View style={styles.actionRow}>
          {data.mapsUrl ? (
            <Button title="Directions" icon={Navigation} variant="secondary" small style={{ flex: 1 }} onPress={() => Linking.openURL(data.mapsUrl!).catch(() => undefined)} />
          ) : null}
          {canAddToCalendar ? <Button title="Calendar" icon={CalendarPlus} variant="secondary" small style={{ flex: 1 }} onPress={addGameToCalendar} accessibilityLabel="Add to calendar" /> : null}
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
