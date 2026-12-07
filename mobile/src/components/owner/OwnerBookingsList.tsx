import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Calendar, Eye, EyeOff, Search, XCircle } from 'lucide-react-native';
import { venueReason } from '../../utils/bookingMoments';
import { Alert, Badge, Button, Chip, ConfirmDialog, DateField, EmptyState, Input, Loader } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { apiErrorMessage } from '../../services/api';
import { bookingService } from '../../services';
import { formatTime, rupees } from '../../utils/format';
import { useNow } from '../../utils/useNow';
import {
  BOOKING_VIEWS, customerName, dayLabel, filterBookings, groupByDay, isFinished, isLive, type BookingView,
} from '../../utils/ownerBookings';

const maskPhone = (phone?: string | null) => (phone ? `${phone.substring(0, 3)}******${phone.substring(phone.length - 1)}` : 'No phone');

const EMPTY_MESSAGES: Record<BookingView, string> = {
  UPCOMING: 'No upcoming bookings yet.',
  TODAY: 'No bookings today.',
  PAST: 'No past bookings in this range.',
  CANCELLED: 'No cancelled bookings.',
  ALL: 'No bookings yet.',
};

/** Why a venue calls a game off (the website offers the same). */
const CANCEL_REASONS = ['Rain', 'Maintenance', 'Venue closed', 'Other'] as const;
type CancelReason = (typeof CANCEL_REASONS)[number];

/** Every booking at the owner's turf, by day: look up a code or cancel. Same rules as the website. */
export function OwnerBookingsList({ initialSearch = '' }: { initialSearch?: string } = {}) {
  useTheme();
  const [bookings, setBookings] = useState<any[]>([]);
  // Recent bookings load first; "Show older bookings" pages back from here.
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [revealed, setRevealed] = useState<string[]>([]);
  // Opened from a gate scan ("View booking"): that pass, whatever its state.
  const [view, setView] = useState<BookingView>(initialSearch ? 'ALL' : 'UPCOMING');
  const [date, setDate] = useState('');
  const [search, setSearch] = useState(initialSearch);
  const [cancelId, setCancelId] = useState<string | null>(null);
  // Why the venue is calling it off: the player sees it ("Called off · Rain").
  const [cancelReason, setCancelReason] = useState<CancelReason>('Rain');
  const [busy, setBusy] = useState(false);
  const now = useNow();

  const load = useCallback(async () => {
    try {
      const page = await bookingService.getOwnerBookings();
      setBookings(page.bookings);
      setOlderCursor(page.olderCursor);
      setError('');
    } catch (err) { setError(apiErrorMessage(err, 'Could not load bookings. Check your connection and try again.')); }
    finally { setIsLoading(false); setRefreshing(false); }
  }, []);

  const loadOlder = async () => {
    if (!olderCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await bookingService.getOwnerBookings(olderCursor);
      setBookings((current) => {
        const seen = new Set(current.map((b) => b.id));
        return [...current, ...page.bookings.filter((b) => !seen.has(b.id))]; // a page may repeat a game
      });
      setOlderCursor(page.olderCursor);
      setError('');
    } catch (err) { setError(apiErrorMessage(err, 'Could not load older bookings. Please try again.')); }
    finally { setLoadingOlder(false); }
  };

  // Fetch on mount; the loader only sets state after its await resolves.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const cancelBooking = async (id: string) => {
    setActionError('');
    setBusy(true);
    try { await bookingService.updateBookingStatus(id, 'CANCELLED', cancelReason); await load(); }
    catch (err) { setActionError(apiErrorMessage(err, 'Could not update this booking. Please try again.')); }
    finally { setBusy(false); setCancelId(null); }
  };

  const days = groupByDay(filterBookings(bookings, { view, search, date }, now), view);
  const filtered = Boolean(search || date);

  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.accent} />}
    >
      <Text style={type.h1}>Bookings</Text>
      <Text style={[type.small, { marginBottom: space.md }]}>See who is coming, look up entry codes and cancel when needed.</Text>
      <Alert message={error} />
      <Alert message={actionError} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingBottom: space.md }}>
        {BOOKING_VIEWS.map((option) => <Chip key={option.value} label={option.label} active={view === option.value} onPress={() => setView(option.value)} />)}
      </ScrollView>
      <Input icon={Search} placeholder="Name or entry code" value={search} onChangeText={setSearch} />
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
        <DateField value={date} onChange={setDate} placeholder="Show one day" style={{ flex: 1 }} />
        {date ? <Button title="Clear" small variant="secondary" onPress={() => setDate('')} style={{ marginTop: 6 }} /> : null}
      </View>

      {isLoading ? <Loader message="Loading bookings..." /> : error && bookings.length === 0 ? (
        <Button title="Try again" variant="secondary" onPress={() => { setIsLoading(true); void load(); }} style={{ marginTop: space.md }} />
      ) : days.length === 0 ? (
        <EmptyState
          icon={Calendar}
          title={filtered ? 'No bookings match your search' : EMPTY_MESSAGES[view]}
          action={filtered ? <Button title="Clear search" small variant="secondary" onPress={() => { setSearch(''); setDate(''); }} /> : undefined}
        />
      ) : days.map((day) => (
        <View key={day.date} style={{ marginTop: space.md }}>
          <View style={styles.dayHead}>
            <Text style={type.h3}>{dayLabel(day.date, now)}</Text>
            <Text style={type.small}>{day.bookings.length} booking{day.bookings.length === 1 ? '' : 's'}</Text>
          </View>
          <View style={styles.list}>
            {day.bookings.map((b, index) => {
              const phone = b.isOffline ? b.guestPhone : b.user?.phone;
              const isRevealed = revealed.includes(b.id);
              const cancelled = b.bookingStatus === 'CANCELLED';
              const finished = isFinished(b, now);
              const live = isLive(b, now);
              return (
                <View key={b.id} style={[styles.row, index > 0 && styles.rowDivider, (cancelled || finished) && { opacity: 0.6 }]}>
                  <View style={styles.time}>
                    <Text style={styles.timeStart}>{formatTime(b.slot?.startTimeUTC)}</Text>
                    <Text style={type.small}>{formatTime(b.slot?.endTimeUTC)}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={styles.rowTop}>
                      <Text style={[type.h3, { flex: 1 }, cancelled && { textDecorationLine: 'line-through' }]} numberOfLines={1}>{customerName(b)}</Text>
                      {/* A TurfArena offer is paid by the platform: the venue still earns the full price. */}
                      <Text style={styles.price}>{rupees(b.totalAmount + (b.discountFundedBy === 'PLATFORM' ? b.discountAmount || 0 : 0))}</Text>
                    </View>
                    <Text style={type.small} numberOfLines={1}>
                      {b.court?.name || 'Court'}{b.bookingType === 'HALF' ? ' · Half court' : ''}{b.bookingCode ? ` · Code ${b.bookingCode}` : ''}
                    </Text>
                    <View style={styles.tags}>
                      {live ? <Badge label="LIVE" tone="live" /> : null}
                      {cancelled ? <Badge label={b.cancelledBy === 'VENUE' ? `CALLED OFF${venueReason(b) ? ` · ${venueReason(b).toUpperCase()}` : ''}` : b.cancelledBy === 'PLAYER' ? 'CANCELLED BY PLAYER' : 'CANCELLED'} tone="danger" /> : null}
                      {!cancelled && b.checkedInAt ? <Badge label="CHECKED IN" tone="success" /> : null}
                      {b.bookingStatus === 'PENDING' ? <Badge label="AWAITING PAYMENT" tone="info" /> : null}
                      {!cancelled && b.isOffline ? <Badge label="WALK-IN" tone="warning" /> : null}
                      {b.discountAmount ? <Badge label={b.discountFundedBy === 'PLATFORM' ? 'TURFARENA OFFER' : `YOUR OFFER −${rupees(b.discountAmount)}`} tone="success" /> : null}
                    </View>
                    {phone ? (
                      <Pressable
                        onPress={() => setRevealed((r) => (isRevealed ? r.filter((x) => x !== b.id) : [...r, b.id]))}
                        style={styles.phone}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={`${isRevealed ? 'Hide' : 'Show'} customer phone`}
                      >
                        <Text style={type.small}>{isRevealed ? phone : maskPhone(phone)}</Text>
                        {isRevealed ? <EyeOff size={14} color={colors.accent} /> : <Eye size={14} color={colors.accent} />}
                      </Pressable>
                    ) : null}
                    {/* Only confirmed games still to finish can be cancelled: a finished one was played, and an unpaid
                        checkout releases itself when its hold runs out. */}
                    {b.bookingStatus === 'CONFIRMED' && !finished ? (
                      <View style={styles.actions}>
                        <Button title="Cancel" icon={XCircle} small variant="danger" disabled={busy} onPress={() => { setCancelReason('Rain'); setCancelId(b.id); }} />
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      ))}

      {!isLoading && olderCursor ? (
        <Button
          title="Show older bookings"
          variant="secondary"
          small
          loading={loadingOlder}
          onPress={() => void loadOlder()}
          style={{ alignSelf: 'center', marginTop: space.lg }}
        />
      ) : null}

      <ConfirmDialog
        visible={Boolean(cancelId)}
        title="Cancel this booking?"
        message={(
          <View style={{ marginTop: space.sm, gap: space.md }}>
            <Text style={[type.body, { textAlign: 'center' }]}>
              {`${bookings.find((b) => b.id === cancelId)?.bookingGroupId ? 'This is a multi-slot booking: all its time slots share one entry pass and payment, so they will all be cancelled together. ' : ''}This can't be undone. If the player paid online, they get a full refund to how they paid.`}
            </Text>
            <Text style={[type.label, { textAlign: 'center' }]}>Why? The player sees this</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' }}>
              {CANCEL_REASONS.map((reason) => (
                <Chip key={reason} label={reason} active={cancelReason === reason} onPress={() => setCancelReason(reason)} />
              ))}
            </View>
          </View>
        )}
        confirmLabel="Yes, cancel booking"
        cancelLabel="No, keep it"
        busy={busy}
        onConfirm={() => cancelId && void cancelBooking(cancelId)}
        onCancel={() => setCancelId(null)}
      />
    </ScrollView>
  );
}

const styles = createStyles(() => ({
  dayHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, marginBottom: space.sm },
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: space.md, padding: space.md },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  time: { width: 70, gap: 2 },
  timeStart: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink },
  price: { fontFamily: fonts.display, fontSize: 18, color: colors.accent },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  phone: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 2 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
}));
