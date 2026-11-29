import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Calendar, CalendarOff, Plus } from 'lucide-react-native';
import { Alert, Button, Chip, DateField, EmptyState, Segmented, Select, Sheet, TimeField } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { turfService } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { dayKeyDate, dayKeyDayName, dayKeyMonth, formatDayLabel, formatTime, rupees, sportLabel, todayIsoInIndia } from '../../utils/format';
import { compareCourtNames, slotBoard, slotBoardDates } from '../../utils/courtSets';
import { useNow } from '../../utils/useNow';

type Tab = 'VIEW' | 'GENERATE' | 'HOLIDAY';
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** What the manager works on: one court, or every court of a court set. */
export type SlotsTarget = { courtId: string } | { courtSetId: string };

/**
 * Mount while open (state resets on each mount). "Schedule" is a board of the day: times down,
 * courts across (one column for a single court). Add slots and Block a day apply to all courts
 * of a set or the chosen ones.
 */
export const ManageSlotsSheet: React.FC<{ visible: boolean; target: SlotsTarget; onClose: () => void; onChanged: () => void }> = ({ visible, target, onClose, onChanged }) => {
  useTheme();
  const courtSetId = 'courtSetId' in target ? target.courtSetId : null;
  const courtId = 'courtId' in target ? target.courtId : null;
  const [tab, setTab] = useState<Tab>('VIEW');
  const [singleCourt, setSingleCourt] = useState<any>(null);
  const [courtSet, setCourtSet] = useState<any>(null);
  const [setCourts, setSetCourts] = useState<any[]>([]);
  // Prices and the preview use the set's first court (every court of a set has the same price).
  const court = courtSetId ? setCourts[0] || null : singleCourt;
  /** The board's columns. */
  const boardCourts = useMemo(() => (courtSetId ? setCourts : singleCourt ? [singleCourt] : []), [courtSetId, setCourts, singleCourt]);
  /** Courts of the set that Generate / Holiday apply to; empty = all of them. */
  const [applyTo, setApplyTo] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [viewDate, setViewDate] = useState('');
  /** Slot being blocked / reopened right now. */
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const now = useNow();
  const [holidayDate, setHolidayDate] = useState('');
  const [previewWeekend, setPreviewWeekend] = useState(false);
  const [gen, setGen] = useState({ startDate: '', endDate: '', daysOfWeek: [1, 2, 3, 4, 5, 6, 0], startTime: '09:00', endTime: '22:00', durationMinutes: 60 });

  const fetchCourt = useCallback(async () => {
    if (!courtId && !courtSetId) return;
    try {
      const turfs = await turfService.getMyTurfs();
      const allCourts = turfs.flatMap((t: any) => t.courts || []);
      if (courtSetId) {
        setCourtSet(turfs.flatMap((t: any) => t.courtSets || []).find((s: any) => s.id === courtSetId) || null);
        setSetCourts(allCourts.filter((c: any) => c.courtSetId === courtSetId).sort((a: any, b: any) => compareCourtNames(a.name, b.name)));
        return;
      }
      const found = allCourts.find((c: any) => c.id === courtId);
      if (found) setSingleCourt(found);
    } catch (err) {
      console.error(err);
      setError('Could not load this court’s slots. Close the manager and try again.');
    }
  }, [courtId, courtSetId]);

  // Fetch on mount; the loader only sets state after its await resolves.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void fetchCourt(); }, [fetchCourt]);

  const existingDates = useMemo(() => slotBoardDates(boardCourts), [boardCourts]);
  const todayKey = todayIsoInIndia();
  const activeDate = viewDate || existingDates.find((d) => d >= todayKey) || existingDates[0] || '';
  const boardRows = useMemo(() => (activeDate ? slotBoard<any>(boardCourts, activeDate) : []), [boardCourts, activeDate]);
  const dayCounts = boardRows.flatMap((row) => row.cells).reduce((counts, slot: any) => {
    if (!slot) return counts;
    // "Open" counts only slots players can still book, not ones whose time has passed.
    if (slot.status === 'AVAILABLE') counts.open += Date.parse(slot.startTimeUTC) > now ? 1 : 0;
    else if (slot.status === 'BLOCKED') counts.blocked += 1;
    else counts.booked += 1;
    return counts;
  }, { open: 0, booked: 0, blocked: 0 });
  // Up to three courts share the width; more scroll sideways.
  const scrollBoard = boardCourts.length > 3;

  const previewSlots = useMemo(() => {
    const toMins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    const toHHmm = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
    if (!gen.startTime || !gen.endTime) return [];
    const rate = (previewWeekend ? court?.weekendPricePerHour || court?.pricePerHour : court?.pricePerHour) || 0;
    const out: { start: string; end: string; price: number }[] = [];
    for (let m = toMins(gen.startTime); m + gen.durationMinutes <= toMins(gen.endTime); m += gen.durationMinutes) {
      out.push({ start: toHHmm(m), end: toHHmm(m + gen.durationMinutes), price: Math.round(rate * gen.durationMinutes / 60 * 100) / 100 });
    }
    return out;
  }, [gen, previewWeekend, court]);

  const generate = async () => {
    setError(''); setSuccess('');
    if (!gen.startDate || !gen.endDate) { setError('Please pick a start date and an end date.'); return; }
    if (!gen.startTime || !gen.endTime) { setError('Please select a daily start time and end time.'); return; }
    if (gen.startTime >= gen.endTime) { setError('Daily end time must be after daily start time.'); return; }
    if (gen.startDate > gen.endDate) { setError('End date must be the same as or later than start date.'); return; }
    if (gen.daysOfWeek.length === 0) { setError('Select at least one day of the week.'); return; }
    if (!courtId && !courtSetId) return;
    setIsLoading(true);
    try {
      if (courtSetId) await turfService.bulkAddSetSlots(courtSetId, { ...gen, ...(applyTo.length ? { courtIds: applyTo } : {}) });
      else if (courtId) await turfService.bulkAddSlots(courtId, gen);
      await fetchCourt();
      onChanged();
      setSuccess('Slots generated.');
      setTab('VIEW');
      setViewDate(gen.startDate);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to generate slots.'));
    } finally {
      setIsLoading(false);
    }
  };

  const blockHoliday = async () => {
    if (!holidayDate || (!courtId && !courtSetId)) { setError('Please pick a date.'); return; }
    setIsLoading(true); setError(''); setSuccess('');
    try {
      if (courtSetId) await turfService.setSetHoliday(courtSetId, holidayDate, applyTo);
      else if (courtId) await turfService.setHolidayMode(courtId, holidayDate);
      await fetchCourt();
      onChanged();
      setSuccess('Holiday availability updated.');
    } catch (err) {
      setError(apiErrorMessage(err, 'Action failed.'));
    } finally {
      setIsLoading(false);
    }
  };

  /** Blocks an open slot or reopens a blocked one. Another tap undoes it, so there is no confirm step. */
  const toggleSlot = async (slot: any) => {
    if (busySlotId) return;
    setError(''); setSuccess('');
    setBusySlotId(slot.id);
    try {
      await turfService.toggleSlotStatus(slot.id, slot.status === 'AVAILABLE' ? 'BLOCKED' : 'AVAILABLE');
      await fetchCourt();
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not update this slot. Please try again.'));
    } finally {
      setBusySlotId(null);
    }
  };

  const cellLabel = (status: string) => (status === 'AVAILABLE' ? 'Open' : status === 'BLOCKED' ? 'Blocked' : status === 'PARTIALLY_BOOKED' ? '½ booked' : 'Booked');
  const cellStyle = (status: string) => {
    if (status === 'AVAILABLE') return { borderColor: colors.primaryLine, backgroundColor: colors.mint };
    if (status === 'PARTIALLY_BOOKED') return { borderColor: colors.warningLine, backgroundColor: colors.warningBg };
    if (status === 'BOOKED') return { borderColor: colors.infoLine, backgroundColor: colors.infoBg };
    return { borderColor: colors.border, backgroundColor: colors.surfaceHigh };
  };
  const cellText = (status: string) => (status === 'AVAILABLE' ? colors.accent : status === 'BOOKED' ? colors.info : status === 'PARTIALLY_BOOKED' ? colors.warning : colors.muted);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      full
      title={courtSet ? courtSet.name : court ? court.name : 'Manage slots'}
      subtitle={courtSet ? `Manage slots · ${sportLabel(courtSet.type)} · ${setCourts.length} courts` : 'Manage slots'}
    >
      <Segmented
        value={tab}
        onChange={(v) => { setTab(v); setError(''); setSuccess(''); }}
        options={[{ value: 'VIEW', label: 'Schedule' }, { value: 'GENERATE', label: 'Add slots' }, { value: 'HOLIDAY', label: 'Block day' }]}
        style={{ marginBottom: space.md }}
      />
      <Alert message={error} />
      <Alert message={success} tone="success" />

      {courtSetId && tab !== 'VIEW' ? (
        <View style={{ marginBottom: space.md }}>
          <Text style={styles.label}>Apply to</Text>
          <View style={styles.grid}>
            <Chip label="All courts" active={applyTo.length === 0} onPress={() => setApplyTo([])} />
            {setCourts.map((c) => {
              const on = applyTo.includes(c.id);
              return <Chip key={c.id} label={c.name} active={on} onPress={() => setApplyTo((ids) => (on ? ids.filter((id) => id !== c.id) : [...ids, c.id]))} />;
            })}
          </View>
        </View>
      ) : null}

      {tab === 'VIEW' ? (
        !boardCourts.length ? null : existingDates.length === 0 ? (
          <EmptyState icon={Calendar} title="No upcoming slots yet" action={<Button title="Add slots" icon={Plus} onPress={() => setTab('GENERATE')} />} />
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingBottom: space.md }}>
              {existingDates.map((d) => {
                const active = d === activeDate;
                return (
                  <Pressable key={d} onPress={() => setViewDate(d)} style={[styles.date, active && styles.dateActive]} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={formatDayLabel(d)}>
                    <Text style={[styles.dateSmall, active && { color: colors.onAccent }]}>{d === todayKey ? 'Today' : dayKeyDayName(d)}</Text>
                    <Text style={[styles.dateNum, active && { color: colors.onAccent }]}>{dayKeyDate(d)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.dayHead}>
              <Text style={type.h3}>{dayKeyDayName(activeDate)}, {dayKeyDate(activeDate)} {dayKeyMonth(activeDate)}</Text>
              <Text style={type.small}>{dayCounts.open} open · {dayCounts.booked} booked · {dayCounts.blocked} blocked</Text>
            </View>

            {boardRows.length === 0 ? (
              <EmptyState icon={Calendar} title={`No slots on ${formatDayLabel(activeDate) || 'this date'}`} message="Pick another day, or add slots for this one." />
            ) : (
              <ScrollView horizontal scrollEnabled={scrollBoard} showsHorizontalScrollIndicator={scrollBoard} contentContainerStyle={{ flexGrow: 1 }}>
                <View style={[styles.board, { flexGrow: 1 }]}>
                  <View style={[styles.boardRow, styles.boardHead]}>
                    <Text style={[styles.headText, styles.timeCol]}>Time</Text>
                    {boardCourts.map((c: any) => (
                      <View key={c.id} style={[scrollBoard ? styles.fixedCol : styles.flexCol, { alignItems: 'center' }]}>
                        <Text style={[styles.headText, c.status !== 'ACTIVE' && { color: colors.muted }]} numberOfLines={1}>{courtSetId ? c.name : 'Status'}</Text>
                        {c.status !== 'ACTIVE' ? <Text style={styles.headSub}>Paused</Text> : null}
                      </View>
                    ))}
                  </View>
                  {boardRows.map((row) => (
                    <View key={row.start} style={styles.boardRow}>
                      <View style={styles.timeCol}>
                        <Text style={styles.time}>{formatTime(row.start)}</Text>
                        <Text style={styles.timeEnd}>{formatTime(row.end)}</Text>
                      </View>
                      {row.cells.map((slot: any, index) => {
                        const colStyle = scrollBoard ? styles.fixedCol : styles.flexCol;
                        const courtName = boardCourts[index]?.name;
                        if (!slot) return <View key={index} style={[colStyle, styles.cellNone]}><Text style={styles.timeEnd}>–</Text></View>;
                        const isPast = Date.parse(slot.startTimeUTC) <= now;
                        const locked = isPast || slot.status === 'BOOKED' || slot.status === 'PARTIALLY_BOOKED';
                        const paused = boardCourts[index]?.status !== 'ACTIVE';
                        return (
                          <Pressable
                            key={slot.id}
                            disabled={locked || Boolean(busySlotId)}
                            onPress={() => void toggleSlot(slot)}
                            style={({ pressed }) => [colStyle, styles.cell, cellStyle(slot.status), (isPast || paused) && { opacity: isPast ? 0.35 : 0.5 }, pressed && { transform: [{ scale: 0.97 }] }]}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: locked, busy: busySlotId === slot.id }}
                            accessibilityLabel={`${courtName}, ${formatTime(row.start)}: ${cellLabel(slot.status)}${isPast ? ', passed' : locked ? '' : slot.status === 'AVAILABLE' ? '. Tap to block' : '. Tap to reopen'}`}
                          >
                            <Text style={[styles.cellText, { color: cellText(slot.status) }]}>{busySlotId === slot.id ? '…' : cellLabel(slot.status)}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </ScrollView>
            )}
            <Text style={[type.small, { marginTop: space.md }]}>
              Tap an open slot to block it, or a blocked one to reopen it. Booked slots can’t be changed.
              {boardCourts.some((c: any) => c.status !== 'ACTIVE') ? ' Faded columns are paused courts.' : ''}
            </Text>
          </>
        )
      ) : null}

      {tab === 'GENERATE' ? (
        <>
          <View style={styles.row}>
            <DateField label="Start date" value={gen.startDate} onChange={(v) => setGen((g) => ({ ...g, startDate: v }))} style={{ flex: 1 }} />
            <DateField label="End date" value={gen.endDate} onChange={(v) => setGen((g) => ({ ...g, endDate: v }))} style={{ flex: 1 }} />
          </View>
          <Text style={styles.label}>Days of the week</Text>
          <View style={[styles.grid, { marginBottom: space.md }]}>
            {DAY_LABELS.map((label, day) => {
              const active = gen.daysOfWeek.includes(day);
              return <Chip key={label} label={label} active={active} onPress={() => setGen((g) => ({ ...g, daysOfWeek: active ? g.daysOfWeek.filter((d) => d !== day) : [...g.daysOfWeek, day] }))} />;
            })}
          </View>
          <View style={styles.row}>
            <TimeField label="Daily start" value={gen.startTime} onChange={(v) => setGen((g) => ({ ...g, startTime: v }))} style={{ flex: 1 }} />
            <TimeField label="Daily end" value={gen.endTime} onChange={(v) => setGen((g) => ({ ...g, endTime: v }))} style={{ flex: 1 }} />
          </View>
          <Select label="Slot length" value={gen.durationMinutes} options={[{ value: 30, label: '30 min' }, { value: 60, label: '1 hour' }, { value: 90, label: '1.5 hours' }, { value: 120, label: '2 hours' }]} onChange={(v) => setGen((g) => ({ ...g, durationMinutes: v }))} />
          <View style={styles.note}>
            <Text style={type.small}>Price: {rupees(court?.pricePerHour)}/hr weekdays · {rupees(court?.weekendPricePerHour || court?.pricePerHour)}/hr weekends</Text>
          </View>
          <Button title={isLoading ? 'Adding slots…' : `Add ${previewSlots.length} slot${previewSlots.length === 1 ? '' : 's'} a day${courtSetId ? ` · ${applyTo.length || setCourts.length} court${(applyTo.length || setCourts.length) === 1 ? '' : 's'}` : ''}`} loading={isLoading} onPress={generate} style={{ marginVertical: space.md }} />

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm }}>
            <Text style={type.h3}>Each day ({previewSlots.length})</Text>
            <Segmented value={previewWeekend ? 'W' : 'D'} onChange={(v) => setPreviewWeekend(v === 'W')} options={[{ value: 'D', label: 'Weekday' }, { value: 'W', label: 'Weekend' }]} style={{ width: 190 }} />
          </View>
          <View style={styles.previewList}>
            {previewSlots.map((p, index) => (
              <View key={p.start} style={[styles.previewRow, index > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
                <Text style={[type.body, { color: colors.ink }]}>{formatTime(p.start)} – {formatTime(p.end)}</Text>
                <Text style={[type.body, { color: colors.accent, fontFamily: fonts.bodySemi }]}>{rupees(p.price)}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}

      {tab === 'HOLIDAY' ? (
        <View style={styles.note}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <CalendarOff size={18} color={colors.accent} />
            <Text style={type.h3}>Block a whole day</Text>
          </View>
          <Text style={[type.small, { marginVertical: space.sm }]}>
            {courtSetId ? `Closes every slot that day on ${applyTo.length ? `${applyTo.length} chosen court${applyTo.length === 1 ? '' : 's'}` : 'all courts'}, for a holiday or maintenance.` : 'Closes every slot that day, for a holiday or maintenance.'} A day with bookings can’t be blocked until they’re cancelled.
          </Text>
          <DateField label="Date" value={holidayDate} onChange={setHolidayDate} />
          <Button title={isLoading ? 'Blocking…' : 'Block day'} icon={CalendarOff} variant="dark" loading={isLoading} disabled={!holidayDate} onPress={blockHoliday} />
        </View>
      ) : null}

    </Sheet>
  );
};

const styles = createStyles(() => ({
  row: { flexDirection: 'row', gap: space.sm },
  label: { fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.inkSoft, marginBottom: 7 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  date: { width: 62, paddingVertical: 8, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', backgroundColor: colors.surface },
  dateActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  dateSmall: { fontFamily: fonts.condensed, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: colors.muted },
  dateNum: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  dayHead: { gap: 2, marginBottom: space.md },
  board: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.sm, paddingVertical: 5, borderTopWidth: 1, borderTopColor: colors.border },
  boardHead: { borderTopWidth: 0, backgroundColor: colors.surfaceHigh, paddingVertical: space.sm },
  headText: { fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.inkSoft },
  headSub: { fontFamily: fonts.bodyMedium, fontSize: 10, color: colors.muted },
  timeCol: { width: 70 },
  flexCol: { flex: 1, minWidth: 64 },
  fixedCol: { width: 84 },
  time: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink },
  timeEnd: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.muted },
  cell: { height: 40, borderRadius: radius.sm, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  cellNone: { height: 40, alignItems: 'center', justifyContent: 'center' },
  cellText: { fontFamily: fonts.condensedBlack, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  previewList: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 },
  note: { backgroundColor: colors.mint, borderRadius: radius.md, padding: space.md },
}));
