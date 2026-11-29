import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BadgeCheck, CalendarX2, ChevronRight, CircleCheck, RotateCcw, UserX, type LucideIcon } from 'lucide-react-native';
import { Alert, Button, Card, Loader, Segmented, SummaryStrip } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { rupees } from '../../utils/format';
import { useAdmin, type AdminSection } from './shared';

export interface AdminOverviewData {
  attention: { ownerRequests: number; refundsNeedingHelp: number; venuesWithoutSlots: number; suspendedAccounts: number };
  today: { games: number; gameValue: number; bookingsMade: number; newPlayers: number };
  trend: { day: string; bookings: number; amount: number }[];
  totals: {
    players: number; owners: number; admins: number; venues: number; activeVenues: number; bookings: number; bookingValue: number;
    onlinePayments: number; platformFees: number; platformFees30Days: number; refunds: number; refundedAmount: number;
  };
}

/** The admin home: what needs doing, today, the last 30 days, and all-time totals. Same as the website. */
export function AdminOverview({ data, error, onRetry }: { data: AdminOverviewData | null; error: string; onRetry: () => void }) {
  useTheme();
  const { go, isSuper } = useAdmin();
  if (!data) {
    return error
      ? <Card><Alert message={error} style={{ marginBottom: space.md }} /><Button title="Try again" variant="secondary" onPress={onRetry} /></Card>
      : <Loader message="Loading the overview..." />;
  }
  const { attention, today, trend, totals } = data;
  const todo: { count: number; icon: LucideIcon; title: string; section: AdminSection; status: string; superOnly?: boolean }[] = [
    { count: attention.ownerRequests, icon: BadgeCheck, title: 'Owner requests waiting', section: 'requests', status: 'PENDING', superOnly: true },
    { count: attention.refundsNeedingHelp, icon: RotateCcw, title: 'Refunds need help', section: 'payments', status: 'REFUND_ATTENTION' },
    { count: attention.venuesWithoutSlots, icon: CalendarX2, title: 'Venues with no slots', section: 'venues', status: 'NO_SLOTS' },
    { count: attention.suspendedAccounts, icon: UserX, title: 'Suspended accounts', section: 'people', status: 'inactive' },
  ];
  const open = todo.filter((t) => t.count > 0 && (!t.superOnly || isSuper));

  return (
    <View style={{ gap: space.lg }}>
      <View>
        <Text style={[type.label, styles.label]}>Needs attention</Text>
        {open.length === 0 ? (
          <View style={styles.clear}><CircleCheck size={18} color={colors.accent} /><Text style={[type.body, { color: colors.accent }]}>Nothing needs you right now.</Text></View>
        ) : open.map(({ count, icon: Icon, title, section, status }) => (
          <Pressable key={title} onPress={() => go(section, status)} style={({ pressed }) => [styles.todo, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${count} ${title}`}>
            <View style={styles.todoIcon}><Icon size={18} color={colors.warning} /></View>
            <Text style={styles.todoCount}>{count}</Text>
            <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>{title}</Text>
            <ChevronRight size={18} color={colors.muted} />
          </Pressable>
        ))}
      </View>

      <View>
        <Text style={[type.label, styles.label]}>Today</Text>
        <View style={styles.hero} accessible accessibilityLabel={`${today.games} games today, ${rupees(today.gameValue)}`}>
          <Text style={styles.heroLabel}>Games today</Text>
          <Text style={styles.heroValue}>{today.games}</Text>
          <Text style={styles.heroHint}>{rupees(today.gameValue)} in bookings</Text>
        </View>
        <SummaryStrip
          style={{ marginTop: space.md }}
          items={[
            { label: 'Booked today', value: today.bookingsMade },
            { label: 'New players', value: today.newPlayers },
            { label: 'Fees (30 days)', value: rupees(totals.platformFees30Days), accent: true },
          ]}
        />
      </View>

      <Trend trend={trend} />

      <View>
        <Text style={[type.label, styles.label]}>All time</Text>
        <View style={styles.totals}>
          <Total label="Venues open" value={`${totals.activeVenues} of ${totals.venues}`} onPress={() => go('venues')} />
          <Total label="Owners" value={String(totals.owners)} onPress={() => go('people')} />
          <Total label="Players" value={String(totals.players)} onPress={() => go('people')} />
          <Total label="Confirmed bookings" value={String(totals.bookings)} onPress={() => go('bookings', 'CONFIRMED')} />
          <Total label="Online payments" value={rupees(totals.onlinePayments)} onPress={() => go('payments', 'SUCCESS')} />
          <Total label="Refunded" value={rupees(totals.refundedAmount)} onPress={() => go('payments', 'REFUNDS')} />
        </View>
      </View>
    </View>
  );
}

function Total({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.total, pressed && { borderColor: colors.accent }]} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`}>
      <Text style={type.small}>{label}</Text>
      <Text style={styles.totalValue} numberOfLines={1}>{value}</Text>
    </Pressable>
  );
}

const CHART_HEIGHT = 120;

/** Confirmed bookings per day for 30 days (by the day they were made); tap a bar for its numbers. */
function Trend({ trend }: { trend: AdminOverviewData['trend'] }) {
  useTheme();
  const [measure, setMeasure] = useState<'bookings' | 'amount'>('bookings');
  const [picked, setPicked] = useState<number | null>(null);
  const values = trend.map((d) => (measure === 'bookings' ? d.bookings : d.amount));
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  const shown = picked === null ? null : trend[picked];
  const dayLabel = (day: string) => `${Number(day.slice(8))} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(day.slice(5, 7)) - 1]}`;

  return (
    <Card>
      <Text style={type.h3}>Last 30 days</Text>
      <Text style={[type.small, { marginBottom: space.md }]}>
        {shown ? `${dayLabel(shown.day)}: ${shown.bookings} booking${shown.bookings === 1 ? '' : 's'} · ${rupees(shown.amount)}` : `Confirmed bookings · ${measure === 'bookings' ? `${total} in all` : rupees(total)}`}
      </Text>
      <Segmented value={measure} onChange={(v) => { setMeasure(v); setPicked(null); }} options={[{ value: 'bookings', label: 'Bookings' }, { value: 'amount', label: 'Value' }]} style={{ marginBottom: space.md }} />
      <View style={styles.chart} accessibilityLabel={`Highest day: ${measure === 'bookings' ? max : rupees(max)}`}>
        {trend.map((d, i) => {
          const h = values[i] ? Math.max(3, (values[i] / max) * CHART_HEIGHT) : 0;
          return (
            <Pressable key={d.day} onPress={() => setPicked(picked === i ? null : i)} style={styles.barSlot} accessibilityLabel={`${dayLabel(d.day)}: ${d.bookings} bookings, ${rupees(d.amount)}`}>
              {h ? <View style={[styles.bar, { height: h }, picked === i && { backgroundColor: colors.ink }]} /> : null}
            </Pressable>
          );
        })}
      </View>
      <View style={styles.axis}>
        <Text style={type.small}>{trend[0] ? dayLabel(trend[0].day) : ''}</Text>
        <Text style={type.small}>Today</Text>
      </View>
    </Card>
  );
}

const styles = createStyles(() => ({
  label: { marginBottom: space.sm },
  clear: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.mint },
  todo: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, marginBottom: space.sm,
    borderRadius: radius.lg, borderWidth: 1, borderLeftWidth: 4, borderColor: colors.warning, backgroundColor: colors.surface,
  },
  todoIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.warningBg },
  todoCount: { fontFamily: fonts.display, fontSize: 22, color: colors.ink, minWidth: 24 },
  hero: { backgroundColor: colors.primary, borderRadius: radius.lg, padding: space.lg, gap: 2 },
  heroLabel: { fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.onAccent, opacity: 0.75 },
  heroValue: { fontFamily: fonts.display, fontSize: 40, color: colors.onAccent },
  heroHint: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.onAccent, opacity: 0.85 },
  chart: { height: CHART_HEIGHT, flexDirection: 'row', alignItems: 'flex-end', borderBottomWidth: 1, borderBottomColor: colors.border },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end', paddingHorizontal: 1 },
  bar: { borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: colors.accent },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  totals: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  total: { width: '48.5%', padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 2 },
  totalValue: { fontFamily: fonts.display, fontSize: 18, color: colors.ink },
}));
