import React from 'react';
import { Pressable, ScrollView, Text } from 'react-native';
import { colors, fonts, radius, space, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { dayKeyDate, dayKeyDayName, dayKeyMonth } from '../../utils/format';

/**
 * Horizontal row of dates ("Today", "Wed 25 Nov"); the selected one is lime. Dates in
 * `fullDates` show greyed with "Full" and can't be picked, so a booked-out day reads as full
 * rather than as the venue being closed.
 */
export const DateStrip: React.FC<{ dates: string[]; selected: string | null; todayKey: string; onSelect: (date: string) => void; fullDates?: ReadonlySet<string> }> = ({
  dates, selected, todayKey, onSelect, fullDates,
}) => {
  useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: 2 }}>
      {dates.map((date) => {
        const active = selected === date;
        const full = Boolean(fullDates?.has(date)) && !active;
        const dayName = date === todayKey ? 'Today' : dayKeyDayName(date);
        return (
          <Pressable
            key={date}
            onPress={() => onSelect(date)}
            disabled={full}
            style={[styles.item, active && styles.active, full && styles.full]}
            accessibilityRole="button"
            accessibilityLabel={`${dayName} ${dayKeyDate(date)} ${dayKeyMonth(date)}${full ? ', fully booked' : ''}`}
            accessibilityState={{ selected: active, disabled: full }}
          >
            <Text style={[styles.day, active && { color: colors.onAccent }]}>{dayName}</Text>
            <Text style={[styles.num, active && { color: colors.onAccent }, full && { color: colors.muted }]}>{dayKeyDate(date)}</Text>
            {full ? <Text style={styles.fullText}>Full</Text>
              : <Text style={[styles.day, active && { color: colors.onAccent }]}>{dayKeyMonth(date)}</Text>}
          </Pressable>
        );
      })}
    </ScrollView>
  );
};

const styles = createStyles(() => ({
  item: { width: 66, paddingVertical: 12, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', backgroundColor: colors.surface },
  active: { backgroundColor: colors.primary, borderColor: colors.primary },
  full: { backgroundColor: colors.bg, borderStyle: 'dashed' },
  fullText: { fontFamily: fonts.condensedBlack, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.danger },
  day: { fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.muted },
  num: { fontFamily: fonts.display, fontSize: 26, color: colors.ink, marginVertical: 1 },
}));
