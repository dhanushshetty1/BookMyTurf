import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { colors, fonts, radius, space, type, createStyles, themed } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { bookingRowStatus } from '../../utils/bookingMoments';
import { formatDateLabel, rupees, slotTimeRange } from '../../utils/format';

const STATUS_COLOR = themed<Record<string, string>>(() => ({
  Cancelled: colors.danger,
  'Called off': colors.warning,
  'Checked in': colors.accent,
  Moved: colors.accent,
  'Payment pending': colors.warning,
  Played: colors.muted,
}));

/**
 * One booking in the Bookings lists: a date block, venue, time and court, and a status
 * only when it says something (Played, Cancelled, Called off, Checked in, Moved, Payment pending). Past bookings are dimmed.
 */
export const BookingRow: React.FC<{ booking: any; upcoming: boolean; onPress: () => void }> = ({ booking, upcoming, onPress }) => {
  useTheme();
  const [day, month] = formatDateLabel(booking.slot?.startTimeUTC).split(' ');
  const status = bookingRowStatus(booking, upcoming);
  const venue = booking.turf?.name || 'Turf booking';
  // What an offer took off (not shown once cancelled: the refund says what came back).
  const saved = booking.discountAmount > 0 && booking.bookingStatus !== 'CANCELLED' ? booking.discountAmount : 0;
  const when = `${slotTimeRange(booking.slot)} · ${booking.court?.name || 'Court'}${booking.bookingType === 'HALF' ? ' · Half court' : ''}`;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, !upcoming && styles.past, pressed && { backgroundColor: colors.surfaceHigh }]}
      accessibilityRole="button"
      accessibilityLabel={`${venue}, ${day} ${month}, ${when}${status ? `, ${status}` : ''}. Shows the booking.`}
    >
      <View style={styles.date}>
        <Text style={[styles.day, upcoming && { color: colors.accent }]}>{day}</Text>
        <Text style={styles.month}>{month}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.h3} numberOfLines={1}>{venue}</Text>
        <Text style={type.small} numberOfLines={1}>{when}</Text>
        {saved ? <Text style={styles.saved} numberOfLines={1}>Saved {rupees(saved)}{booking.bookingGroup?.offerTitle ? ` · ${booking.bookingGroup.offerTitle}` : ''}</Text> : null}
      </View>
      {status ? <Text style={[styles.status, { color: STATUS_COLOR[status] ?? colors.inkSoft }]}>{status}</Text> : null}
      <ChevronRight size={18} color={colors.muted} />
    </Pressable>
  );
};

const styles = createStyles(() => ({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, marginBottom: space.sm,
    backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
  },
  past: { opacity: 0.75 },
  date: { width: 44, alignItems: 'center', paddingRight: space.md, borderRightWidth: 1, borderRightColor: colors.border },
  day: { fontFamily: fonts.display, fontSize: 24, color: colors.ink },
  month: { fontFamily: fonts.condensed, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.muted },
  saved: { fontFamily: fonts.bodySemi, fontSize: 12.5, color: colors.accent },
  status: { fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
}));
