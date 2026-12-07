import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CalendarClock } from 'lucide-react-native';
import { Alert, Button, Loader, Sheet } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { DateStrip } from '../turf/DateStrip';
import { bookingService, type RescheduleOptions } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { formatDayLabel, formatTime, rupees, toIsoDateKey, todayIsoInIndia } from '../../utils/format';

/** Days offered for a move (the server still keeps to the booking window). */
const DAYS_SHOWN = 14;

const addDays = (key: string, days: number) => {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/**
 * Reschedule a booking: pick a day, then a free time at the same venue, sport and price. Free of
 * charge, the entry pass stays the same. Same as the website's Reschedule booking.
 */
export const RescheduleSheet: React.FC<{ booking: any | null; onClose: () => void; onMoved: (booking: any) => void }> = ({ booking, onClose, onMoved }) => {
  useTheme();
  const today = todayIsoInIndia();
  const dates = useMemo(() => Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(today, i)), [today]);
  const bookingDay = booking ? toIsoDateKey(booking.slot?.startTimeUTC) : today;
  const [date, setDate] = useState(bookingDay);
  const [options, setOptions] = useState<RescheduleOptions | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);

  // A new booking opens on its own day.
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (booking && booking.id !== openedFor) {
    setOpenedFor(booking.id);
    setDate(dates.includes(bookingDay) ? bookingDay : today);
    setPicked(null);
    setError('');
  }

  useEffect(() => {
    if (!booking) return undefined;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a loading flag for the request below
    setLoading(true);
    bookingService.rescheduleOptions(booking.id, date)
      .then((result) => { if (live) { setOptions(result); setError(''); } })
      .catch((err) => { if (live) setError(apiErrorMessage(err, 'Could not load free times. Check your connection and try again.')); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [booking, date]);

  if (!booking) return null;
  const chosen = options?.slots.find((s) => s.slotId === picked) || null;

  const move = async () => {
    if (!chosen) return;
    setMoving(true);
    setError('');
    try {
      onMoved(await bookingService.reschedule(booking.id, chosen.slotId));
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not reschedule the booking. Please try again.'));
      setPicked(null);
      // The time may have just gone: show what's free now.
      bookingService.rescheduleOptions(booking.id, date).then(setOptions).catch(() => undefined);
    } finally {
      setMoving(false);
    }
  };

  const movesLeft = options?.movesLeft ?? 0;
  return (
    <Sheet
      visible={Boolean(booking)}
      onClose={onClose}
      full
      title="Reschedule booking"
      subtitle={`Now ${formatDayLabel(booking.slot?.startTimeUTC)}, ${formatTime(booking.slot?.startTimeUTC)} · ${booking.court?.name || 'Court'}`}
      footer={options?.canMove ? (
        <View style={styles.footer}>
          <Button
            title={chosen ? `Reschedule to ${formatDayLabel(chosen.startTimeUTC)}, ${formatTime(chosen.startTimeUTC)}` : 'Pick a new time'}
            icon={CalendarClock}
            disabled={!chosen}
            loading={moving}
            onPress={() => void move()}
          />
        </View>
      ) : null}
    >
      {options && !options.canMove ? (
        <Alert message={options.reason} tone="info" />
      ) : (
        <>
          <Text style={[type.small, { marginBottom: space.md }]}>
            Free of charge: same venue and sport, same price ({rupees(options?.price)}). Your entry pass stays the same.
            {options ? ` ${movesLeft === 1 ? 'You can reschedule it once.' : `You can reschedule it ${movesLeft} more times.`}` : ''}
          </Text>
          <DateStrip dates={dates} selected={date} todayKey={today} onSelect={(d) => { setDate(d); setPicked(null); }} />
          <Alert message={error} style={{ marginTop: space.md }} />
          <View style={{ marginTop: space.lg }}>
            {loading ? <Loader message="Finding free times…" /> : options?.slots.length ? (
              <View style={styles.grid}>
                {options.slots.map((slot) => {
                  const active = slot.slotId === picked;
                  return (
                    <Pressable
                      key={slot.slotId}
                      onPress={() => setPicked(slot.slotId)}
                      style={[styles.slot, active && styles.slotActive]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${formatTime(slot.startTimeUTC)} to ${formatTime(slot.endTimeUTC)}, ${slot.courtName}`}
                    >
                      <Text style={[styles.slotTime, active && { color: colors.onAccent }]}>{formatTime(slot.startTimeUTC)}</Text>
                      <Text style={[styles.slotCourt, active && { color: colors.onAccent }]} numberOfLines={1}>{slot.courtName}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : options ? (
              <Text style={[type.small, { textAlign: 'center', paddingVertical: space.xl }]}>No free times at this price on this day. Try another day.</Text>
            ) : null}
          </View>
        </>
      )}
    </Sheet>
  );
};

const styles = createStyles(() => ({
  footer: { paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  slot: { width: '31.5%', paddingVertical: 12, paddingHorizontal: 6, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center' },
  slotActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  slotTime: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink },
  slotCourt: { fontFamily: fonts.body, fontSize: 11.5, color: colors.muted, marginTop: 2 },
}));
