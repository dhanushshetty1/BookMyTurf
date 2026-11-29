import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { SportIcon, type SportName } from '../ui/SportIcon';
import { colors, fonts, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { rupees } from '../../utils/format';
import type { VenueCourtRow } from '../../utils/venueList';

const ICON_SPORTS = new Set<string>(['FOOTBALL', 'CRICKET', 'TENNIS', 'PICKLEBALL', 'BADMINTON']);

/** "Cricket · Half court Rs 700", "Half court Rs 700" or "Full court". */
const rowDetail = (row: VenueCourtRow) =>
  [row.detail, row.halfPrice ? `Half court ${rupees(row.halfPrice)}` : ''].filter(Boolean).join(' · ') || 'Full court';

/**
 * One court (or court set) in a list: sport, name, details, price and today's open slots.
 * Used on venue cards, the venue page and the court picker. `first` drops the top divider;
 * `showOpen: false` leaves out the open count (when something nearby already says it);
 * `selected` marks the court being booked.
 */
export const CourtRow: React.FC<{
  row: VenueCourtRow;
  first?: boolean;
  showOpen?: boolean;
  selected?: boolean;
  onPress: () => void;
  onPressIn?: () => void;
}> = ({ row, first = false, showOpen = true, selected = false, onPress, onPressIn }) => {
  useTheme();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      style={({ pressed }) => [styles.row, !first && styles.rowBorder, pressed && { backgroundColor: colors.surfaceHigh }]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${selected ? '' : 'Book '}${row.name}, ${rowDetail(row)}, ${rupees(row.price)} an hour, ${row.openToday ? `${row.openToday} open today` : 'full today'}`}
    >
      <View style={styles.sportIcon}>
        {ICON_SPORTS.has(row.type) ? <SportIcon name={row.type as SportName} color={colors.accent} size={20} /> : null}
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={[styles.name, selected && { color: colors.accent }]} numberOfLines={1}>{row.name}</Text>
        <Text style={type.small} numberOfLines={1}>{rowDetail(row)}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 1 }}>
        <Text style={styles.price}>{row.price ? rupees(row.price) : '—'}<Text style={styles.per}>/hr</Text></Text>
        {showOpen ? <Text style={[styles.open, !row.openToday && { color: colors.muted }]}>{row.openToday ? `${row.openToday} open today` : 'Full today'}</Text> : null}
      </View>
      {selected ? <Check size={18} color={colors.accent} strokeWidth={2.6} /> : null}
    </Pressable>
  );
};

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm + 2 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  sportIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  price: { fontFamily: fonts.display, fontSize: 17, color: colors.accent },
  per: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.muted },
  open: { fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 0.4, color: colors.accent },
}));
