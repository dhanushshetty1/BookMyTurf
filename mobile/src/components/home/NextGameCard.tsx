import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronRight, Play, TicketCheck, type LucideIcon } from 'lucide-react-native';
import { Button } from '../ui';
import { colors, fonts, radius, SLANT, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { courtCaption, formatDayLabel, formatTime, toIsoDateKey, todayIsoInIndia } from '../../utils/format';
import { startsIn } from '../../utils/home';

/** A text button in the card's bottom bar. */
export type NextGameAction = { label: string; icon: LucideIcon; onPress: () => void };

/**
 * The player's next booking in one compact card (Home and Bookings): time, venue, court, how
 * soon it starts and the entry pass. A cricket booking in its scoring window offers Start
 * match (or Resume match); `actions` adds a bar of text buttons (Reschedule · Cancel). The
 * card and its buttons are siblings, never nested pressables.
 */
export const NextGameCard: React.FC<{
  booking: any;
  now: number;
  onOpen: () => void;
  /** Set when the booking can be scored now. */
  match?: { live: boolean; onPress: () => void } | null;
  actions?: NextGameAction[];
  /** "Your next game", "Playing now" or "Just played". */
  label?: string;
}> = ({ booking, now, onOpen, match, actions, label = 'Your next game' }) => {
  useTheme();
  const start = booking.slot?.startTimeUTC;
  const startMs = new Date(start).getTime();
  const endMs = new Date(booking.slot?.endTimeUTC).getTime();
  const [clock, meridiem] = formatTime(start).split(' ');
  const day = toIsoDateKey(start) === todayIsoInIndia(now) ? 'Today' : formatDayLabel(start);
  const soon = startsIn(startMs, endMs, now);
  const pass = booking.bookingCode;

  return (
    <View style={styles.card}>
      {/* Lime accent inside the card: the rounded corners clip it, so every edge stays even. */}
      <View style={styles.accent} />
      <Pressable
        onPress={onOpen}
        style={({ pressed }) => [styles.main, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${booking.turf?.name || 'Turf booking'}, ${day} at ${formatTime(start)}${soon ? `, ${soon}` : ''}. Opens your bookings.`}
      >
        <View style={styles.when}>
          <Text style={styles.clock}>{clock}</Text>
          <Text style={styles.day} numberOfLines={1}>{meridiem} · {day}</Text>
        </View>
        <View style={styles.divider} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.eyebrowRow}>
            <Text style={type.eyebrow}>{label}</Text>
            {soon ? <Text style={[styles.soon, soon === 'Live now' && { color: colors.blaze }]}>{soon}</Text> : null}
          </View>
          <Text style={type.h3} numberOfLines={1}>{booking.turf?.name || 'Turf booking'}</Text>
          <Text style={type.small} numberOfLines={1}>{courtCaption(booking.court || {})}</Text>
        </View>
        <ChevronRight size={18} color={colors.muted} />
      </Pressable>

      {pass || match ? (
        <View style={styles.footer}>
          {pass ? (
            <View style={styles.pass} accessibilityLabel={`Entry pass ${pass}`}>
              <TicketCheck size={14} color={colors.accent} />
              <Text style={styles.passLabel}>Pass</Text>
              <Text style={styles.passCode}>{pass}</Text>
            </View>
          ) : <View />}
          {match ? (
            <Button title={match.live ? 'Resume match' : 'Start match'} icon={Play} small onPress={match.onPress} />
          ) : null}
        </View>
      ) : null}

      {actions?.length ? (
        <View style={styles.actions}>
          {actions.map(({ label, icon: Icon, onPress }, i) => (
            <Pressable
              key={label}
              onPress={onPress}
              style={({ pressed }) => [styles.action, i > 0 && styles.actionDivider, pressed && { backgroundColor: colors.surfaceHigh }]}
              accessibilityRole="button"
              accessibilityLabel={`${label} this booking`}
            >
              <Icon size={15} color={colors.accent} />
              <Text style={styles.actionText}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
};

const styles = createStyles(() => ({
  // One even 1 px border all round; the accent bar sits inside it.
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.primaryLine, overflow: 'hidden' },
  accent: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: colors.accent },
  main: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingLeft: space.md + 4, paddingRight: space.md },
  when: { width: 72, alignItems: 'flex-start' },
  divider: { width: 1, alignSelf: 'stretch', backgroundColor: colors.border },
  clock: { fontFamily: fonts.display, fontSize: 28, color: colors.accent, transform: [{ skewX: SLANT }] },
  day: { fontFamily: fonts.condensed, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.muted },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  soon: { fontFamily: fonts.condensedItalic, fontSize: 12, letterSpacing: 0.6, color: colors.accent },
  footer: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, minHeight: 48,
    paddingLeft: space.md + 4, paddingRight: space.md, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: colors.border,
  },
  pass: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  passLabel: { fontFamily: fonts.condensed, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.muted },
  actions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44 },
  actionDivider: { borderLeftWidth: 1, borderLeftColor: colors.border },
  actionText: { fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', color: colors.accent },
  passCode: { fontFamily: fonts.display, fontSize: 17, letterSpacing: 2, color: colors.ink },
}));
