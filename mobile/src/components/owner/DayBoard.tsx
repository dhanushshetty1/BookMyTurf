/**
 * The owner's day board: every court of the venue across, the day's times down, and who has each
 * slot (online, walk-in, checked in, awaiting payment), what's blocked and what's open. Tap a game
 * to check it in or find it in Bookings; tap an open slot to add a walk-in there or block it; tap a
 * blocked one to reopen it. Same as the website's Day board
 * (client/src/pages/owner/OwnerDayBoard/OwnerDayBoard.tsx).
 */
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { ArrowLeft, Ban, CalendarX2, CheckCircle2, LayoutGrid, Lock, Search, Unlock, Zap } from 'lucide-react-native';
import { Alert, Button, EmptyState, IconButton, Loader, Sheet } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { bookingService, turfService } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { dayKeyDate, dayKeyDayName, dayKeyMonth, formatTime, sportLabel, todayIsoInIndia } from '../../utils/format';
import { useNow } from '../../utils/useNow';
import {
  boardCell, boardColumns, boardDates, boardRows, boardSummary, nowRow,
  type BoardBooking, type BoardColumn, type BoardSlot, type CellKind, type OwnerDay,
} from '../../utils/dayBoard';
import { OfflineBookingSheet } from './OfflineBookingSheet';
import { WalkInMoment, type SavedWalkIn } from './OwnerMoments';

const TIME_COL = 64;
const ROW_H = 58;
const MIN_COL = 104;
const REFRESH_MS = 60_000;

/** The court's sport, unless its name already says it ("Cricket"). */
const otherSport = (court: { name: string; type: string }) => {
  const sport = sportLabel(court.type);
  return court.name.toLowerCase().includes(sport.toLowerCase()) ? '' : sport;
};

/** A tapped cell: the court and slot, for its sheet. */
type Picked = { column: BoardColumn; slot: BoardSlot };

export function DayBoard() {
  useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const now = useNow(30_000);
  const todayKey = todayIsoInIndia();
  const [date, setDate] = useState(todayKey);
  const [day, setDay] = useState<OwnerDay | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [walkInAt, setWalkInAt] = useState<{ courtId: string; date: string; slotId: string } | null>(null);
  const [walkIn, setWalkIn] = useState<SavedWalkIn | null>(null);
  const [walkInToday, setWalkInToday] = useState<{ games: number; earned: number } | null>(null);

  const load = useCallback(async (forDate: string) => {
    try {
      const next = await bookingService.getOwnerDay(forDate);
      setDay(next);
      setError('');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load the day board. Check your connection and try again.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Load the chosen day when the screen opens or comes back, and every minute while it's open.
  useFocusEffect(useCallback(() => {
    void load(date);
    const timer = setInterval(() => void load(date), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load, date]));

  const pickDate = (next: string) => {
    if (next === date) return;
    setLoading(true);
    setDay(null);
    setDate(next);
  };

  const turf = day?.date === date ? day.turfs[0] || null : null;
  const columns = useMemo(() => boardColumns(turf), [turf]);
  const rows = useMemo(() => boardRows(columns), [columns]);
  const summary = useMemo(() => boardSummary(columns), [columns]);
  const liveRow = date === todayKey ? nowRow(rows, now) : -1;
  // Up to three courts share the width; more scroll sideways.
  const available = width - space.lg * 2 - TIME_COL;
  const colWidth = columns.length && available / columns.length >= MIN_COL ? available / columns.length : 112;

  const walkInSaved = (saved: SavedWalkIn) => {
    void load(date);
    setWalkInToday(null);
    setTimeout(() => setWalkIn(saved), 350);
    bookingService.getOwnerOverview()
      .then((o) => setWalkInToday({ games: o.today.games, earned: o.today.revenue }))
      .catch(() => undefined);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={styles.topBar}>
        <IconButton icon={ArrowLeft} label="Back" onPress={() => router.back()} bg={colors.surfaceHigh} />
        <View style={{ flex: 1 }}>
          <Text style={type.eyebrow}>Day board</Text>
          <Text style={type.small} numberOfLines={1}>{turf?.name || 'Every court, hour by hour'}</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dates} style={{ flexGrow: 0 }}>
        {boardDates(todayKey).map((d) => {
          const active = d === date;
          return (
            <Pressable key={d} onPress={() => pickDate(d)} style={[styles.date, active && styles.dateActive]} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={`${dayKeyDayName(d)} ${dayKeyDate(d)} ${dayKeyMonth(d)}`}>
              <Text style={[styles.dateSmall, active && { color: colors.onAccent }]}>{d === todayKey ? 'Today' : dayKeyDayName(d)}</Text>
              <Text style={[styles.dateNum, active && { color: colors.onAccent }]}>{dayKeyDate(d)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(date); }} tintColor={colors.accent} />}
      >
        <View style={styles.dayHead}>
          <Text style={type.h3}>{dayKeyDayName(date)}, {dayKeyDate(date)} {dayKeyMonth(date)}</Text>
          {turf ? <Text style={type.small}>{summary.games === 1 ? '1 game' : `${summary.games} games`}{summary.checkedIn ? ` · ${summary.checkedIn} checked in` : ''}</Text> : null}
        </View>
        <Alert message={error} />

        {loading && !turf ? <Loader message="Loading the day…" /> : !turf ? (
          error ? <Button title="Try again" variant="secondary" onPress={() => { setLoading(true); void load(date); }} /> : (
            <EmptyState icon={LayoutGrid} title="No venue yet" message="Register your turf and add courts to see them here." />
          )
        ) : rows.length === 0 ? (
          <EmptyState icon={CalendarX2} title="No slots this day" message="Open slots for this day from My Turf, Manage slots." />
        ) : (
          <>
            <Legend />
            <View style={styles.board}>
              {/* Times stay put while the courts scroll sideways. */}
              <View style={{ width: TIME_COL }}>
                <View style={[styles.headCell, { width: TIME_COL }]}><Text style={styles.headText}>Time</Text></View>
                {rows.map((row, i) => (
                  <View key={row.start} style={[styles.timeCell, i === liveRow && styles.timeLive]}>
                    <Text style={[styles.time, i === liveRow && { color: colors.accent }]}>{formatTime(row.start)}</Text>
                    <Text style={styles.timeEnd}>{i === liveRow ? 'Now' : formatTime(row.end)}</Text>
                  </View>
                ))}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={colWidth === 112} style={{ flex: 1 }}>
                <View>
                  <View style={{ flexDirection: 'row' }}>
                    {columns.map(({ court, group }) => (
                      <View key={court.id} style={[styles.headCell, { width: colWidth }]}>
                        <Text style={styles.headGroup} numberOfLines={1}>{[group || otherSport(court), court.status !== 'ACTIVE' ? 'Paused' : ''].filter(Boolean).join(' · ') || ' '}</Text>
                        <Text style={[styles.headText, court.status !== 'ACTIVE' && { color: colors.muted }]} numberOfLines={1}>{court.name}</Text>
                      </View>
                    ))}
                  </View>
                  {rows.map((row, i) => (
                    <View key={row.start} style={[{ flexDirection: 'row' }, i === liveRow && styles.rowLive]}>
                      {row.cells.map((slot, index) => {
                        const column = columns[index];
                        if (!slot) return <View key={index} style={[styles.cellWrap, { width: colWidth }]}><Text style={styles.none}>–</Text></View>;
                        const cell = boardCell(slot, now);
                        const tappable = cell.kind !== 'past' && cell.kind !== 'linked' && !(column.court.status !== 'ACTIVE' && cell.kind === 'open');
                        return (
                          <View key={slot.id} style={[styles.cellWrap, { width: colWidth }]}>
                            <Pressable
                              disabled={!tappable}
                              onPress={() => setPicked({ column, slot })}
                              style={({ pressed }) => [styles.cell, cellStyles(cell.kind), column.court.status !== 'ACTIVE' && { opacity: 0.55 }, pressed && { transform: [{ scale: 0.97 }] }]}
                              accessibilityRole="button"
                              accessibilityState={{ disabled: !tappable }}
                              accessibilityLabel={`${column.court.name}, ${formatTime(slot.startTimeUTC)}: ${cell.title}${cell.sub ? `, ${cell.sub}` : ''}`}
                            >
                              <Text style={[styles.cellTitle, { color: cellInk(cell.kind) }]} numberOfLines={1}>{cell.title}</Text>
                              {cell.sub ? <Text style={[styles.cellSub, cell.kind === 'in' && { color: colors.onAccent }]} numberOfLines={1}>{cell.sub}</Text> : null}
                            </Pressable>
                          </View>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </ScrollView>
            </View>
            <Text style={[type.small, { marginTop: space.md }]}>Tap a game to check it in, or an open slot to add a walk-in or block it.</Text>
          </>
        )}
      </ScrollView>

      {picked ? (
        <SlotSheet
          picked={picked}
          now={now}
          isToday={date === todayKey}
          onClose={() => setPicked(null)}
          onChanged={() => { setPicked(null); void load(date); }}
          onWalkIn={() => { const { column, slot } = picked; setPicked(null); setWalkInAt({ courtId: column.court.id, date, slotId: slot.id }); }}
          onFind={(code) => { setPicked(null); router.navigate({ pathname: '/owner', params: { section: 'bookings', code, n: String(Date.now()) } }); }}
        />
      ) : null}
      {walkInAt ? <OfflineBookingSheet visible initial={walkInAt} onClose={() => setWalkInAt(null)} onSaved={walkInSaved} /> : null}
      {walkIn ? (
        <WalkInMoment
          walkIn={walkIn}
          today={walkInToday}
          onClose={() => setWalkIn(null)}
          onAddAnother={() => setWalkIn(null)}
          onSchedule={() => setWalkIn(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

/** What a tapped cell offers: a game's details and check-in, or block / reopen / walk-in for a slot. */
function SlotSheet({ picked, now, isToday, onClose, onChanged, onWalkIn, onFind }: {
  picked: Picked; now: number; isToday: boolean;
  onClose: () => void; onChanged: () => void; onWalkIn: () => void; onFind: (code: string) => void;
}) {
  useTheme();
  const { column, slot } = picked;
  const cell = boardCell(slot, now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const when = `${formatTime(slot.startTimeUTC)} – ${formatTime(slot.endTimeUTC)}`;
  const courtLine = `${column.group ? `${column.group} · ` : ''}${column.court.name} · ${when}`;

  const run = async (action: () => Promise<unknown>, failed: string) => {
    setBusy(true); setError('');
    try { await action(); onChanged(); } catch (err) { setError(apiErrorMessage(err, failed)); setBusy(false); }
  };

  if (cell.booking) {
    const games = [cell.booking, ...cell.others];
    return (
      <Sheet visible onClose={onClose} title={cell.title} subtitle={courtLine}>
        <Alert message={error} />
        {games.map((b, i) => <BookingLines key={b.id} booking={b} first={i === 0} many={games.length > 1} />)}
        <View style={{ gap: space.sm, marginTop: space.md }}>
          {games.filter((b) => b.bookingStatus === 'CONFIRMED' && !b.checkedInAt && b.bookingCode && isToday).map((b) => (
            <Button key={b.id} title={games.length > 1 ? `Check in ${b.customerName}` : 'Check in'} icon={CheckCircle2} loading={busy} onPress={() => void run(() => bookingService.checkIn(b.bookingCode!), 'Could not check in this pass.')} />
          ))}
          {cell.booking.bookingCode ? <Button title="Find in Bookings" icon={Search} variant="secondary" onPress={() => onFind(cell.booking!.bookingCode!)} /> : null}
        </View>
      </Sheet>
    );
  }

  const blocked = cell.kind === 'blocked';
  const past = Date.parse(slot.startTimeUTC) <= now;
  return (
    <Sheet visible onClose={onClose} title={blocked ? 'Blocked slot' : 'Open slot'} subtitle={courtLine}>
      <Alert message={error} />
      {past ? <Text style={type.body}>{'This slot has started, so it can\'t be changed.'}</Text> : blocked ? (
        <>
          <Text style={[type.body, { marginBottom: space.md }]}>{'Players can\'t book it. Reopen it to take bookings again.'}</Text>
          <Button title="Reopen slot" icon={Unlock} loading={busy} onPress={() => void run(() => turfService.toggleSlotStatus(slot.id, 'AVAILABLE'), 'Could not reopen this slot.')} />
        </>
      ) : (
        <View style={{ gap: space.sm }}>
          <Button title="Add walk-in here" icon={Zap} onPress={onWalkIn} disabled={busy} />
          <Button title="Block slot" icon={Lock} variant="secondary" loading={busy} onPress={() => void run(() => turfService.toggleSlotStatus(slot.id, 'BLOCKED'), 'Could not block this slot.')} />
        </View>
      )}
    </Sheet>
  );
}

function BookingLines({ booking, first, many }: { booking: BoardBooking; first: boolean; many: boolean }) {
  useTheme();
  const status = booking.bookingStatus === 'PENDING'
    ? 'Awaiting payment'
    : booking.checkedInAt ? `Checked in at ${formatTime(booking.checkedInAt)}` : 'Not checked in yet';
  const lines: [string, string][] = [
    ...(many ? [['Name', booking.customerName] as [string, string]] : []),
    ['Entry code', booking.bookingCode || '–'],
    ['Booked', booking.isOffline ? 'Walk-in' : 'Online'],
    ['Court', booking.bookingType === 'HALF' ? 'Half court' : 'Full court'],
    ['Status', status],
  ];
  return (
    <View style={[styles.lines, !first && { marginTop: space.sm }]}>
      {lines.map(([label, value]) => (
        <View key={label} style={styles.line}>
          <Text style={type.small}>{label}</Text>
          <Text style={[styles.lineValue, label === 'Status' && booking.checkedInAt ? { color: colors.accent } : null]}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

function Legend() {
  useTheme();
  const items: { kind: CellKind; label: string }[] = [
    { kind: 'booked', label: 'Online' }, { kind: 'walkIn', label: 'Walk-in' }, { kind: 'in', label: 'Checked in' },
    { kind: 'paying', label: 'Awaiting payment' }, { kind: 'blocked', label: 'Blocked' }, { kind: 'open', label: 'Open' },
  ];
  return (
    <View style={styles.legend}>
      {items.map((item) => (
        <View key={item.kind} style={styles.legendItem}>
          <View style={[styles.swatch, cellStyles(item.kind)]}>{item.kind === 'blocked' ? <Ban size={8} color={colors.muted} /> : null}</View>
          <Text style={styles.legendText}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

const cellStyles = (kind: CellKind) => {
  switch (kind) {
    case 'in': return { backgroundColor: colors.primary, borderColor: colors.primary };
    case 'booked': return { backgroundColor: colors.infoBg, borderColor: colors.info, borderLeftWidth: 3 };
    case 'walkIn': return { backgroundColor: colors.mint, borderColor: colors.accent, borderLeftWidth: 3 };
    case 'paying': return { backgroundColor: colors.warningBg, borderColor: colors.warning, borderLeftWidth: 3, borderStyle: 'dashed' as const };
    case 'linked': return { backgroundColor: colors.neutralBg, borderColor: colors.border };
    case 'blocked': return { backgroundColor: colors.surfaceHigh, borderColor: colors.border };
    case 'open': return { backgroundColor: 'transparent', borderColor: colors.border, borderStyle: 'dashed' as const };
    default: return { backgroundColor: 'transparent', borderColor: 'transparent' };
  }
};
const cellInk = (kind: CellKind) => (kind === 'in' ? colors.onAccent : kind === 'open' || kind === 'blocked' || kind === 'linked' || kind === 'past' ? colors.muted : colors.ink);

const styles = createStyles(() => ({
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  dates: { gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  date: { width: 58, paddingVertical: 8, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', backgroundColor: colors.surface },
  dateActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  dateSmall: { fontFamily: fonts.condensed, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: colors.muted },
  dateNum: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  scroll: { paddingHorizontal: space.lg, paddingBottom: space.xxl },
  dayHead: { gap: 2, marginBottom: space.md },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: 6, marginBottom: space.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 14, height: 14, borderRadius: 3, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  legendText: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.inkSoft },
  board: { flexDirection: 'row', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface },
  headCell: { height: 52, paddingHorizontal: 8, justifyContent: 'center', backgroundColor: colors.surfaceHigh, borderBottomWidth: 1, borderBottomColor: colors.border },
  headGroup: { fontFamily: fonts.bodyMedium, fontSize: 10, color: colors.muted },
  headText: { fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.inkSoft },
  timeCell: { height: ROW_H, paddingHorizontal: 8, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: colors.hairline, borderRightWidth: 1, borderRightColor: colors.border },
  timeLive: { backgroundColor: colors.mint },
  rowLive: { backgroundColor: colors.mint },
  time: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink },
  timeEnd: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.muted },
  cellWrap: { height: ROW_H, padding: 4, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: colors.hairline },
  cell: { flex: 1, borderRadius: radius.sm, borderWidth: 1, paddingHorizontal: 8, justifyContent: 'center' },
  cellTitle: { fontFamily: fonts.bodySemi, fontSize: 13 },
  cellSub: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.muted, marginTop: 1 },
  none: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.faint, textAlign: 'center' },
  lines: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: space.md, gap: 8 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  lineValue: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink, flexShrink: 1, textAlign: 'right' },
}));
