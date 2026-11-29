import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { LogIn, Play, RefreshCw, TicketCheck, UserPlus, UserRound, XCircle } from 'lucide-react-native';
import { Alert, Button, ConfirmDialog, Display, EmptyState, FadeIn, IconButton, Screen, Segmented, Skeleton } from '../../components/ui';
import { BookingDetailsSheet, type BookingDetailsData } from '../../components/booking/BookingDetailsSheet';
import { BookingRow } from '../../components/booking/BookingRow';
import { NextGameCard } from '../../components/home/NextGameCard';
import { colors, radius, space, type, createStyles } from '../../components/ui/theme';
import { useTheme } from '../../components/ui/useTheme';
import { openForScoring, SavedMatchRow, useSavedMatches, type ScorableBooking } from '../../features/match-scoring';
import { bookingService } from '../../services';
import { bookingsResource, useOlderBookings, useResource } from '../../lib/appData';
import { apiErrorMessage } from '../../services/api';
import { useAppSelector } from '../../store';
import { bookingKey, featuredGames, gameMoment, splitBookings } from '../../utils/bookings';
import { slotTimeRange } from '../../utils/format';
import { useNow } from '../../utils/useNow';

export default function AccountScreen() {
  useTheme();
  const { user, isAuthenticated } = useAppSelector((s) => s.auth);
  const router = useRouter();

  if (!isAuthenticated || !user) {
    return (
      <Screen>
        <Text style={type.eyebrow}>My bookings</Text>
        <Display size={30} style={{ marginTop: 2 }}>Bookings</Display>
        <EmptyState
          icon={TicketCheck}
          title="Log in to see your bookings"
          message="Your upcoming games, entry passes and past bookings live here."
          action={(
            <View style={{ gap: space.sm, alignSelf: 'stretch' }}>
              <Button title="Log in" icon={LogIn} onPress={() => router.push('/login')} />
              <Button title="Create account" icon={UserPlus} variant="secondary" onPress={() => router.push('/register')} />
            </View>
          )}
        />
      </Screen>
    );
  }

  return <PlayerDashboard />;
}

type ListTab = 'upcoming' | 'past' | 'matches';

function PlayerDashboard() {
  useTheme();
  const user = useAppSelector((s) => s.auth.user)!;
  const router = useRouter();
  const now = useNow();
  // Your bookings show at once (kept on the phone) and refresh in the background; Home and
  // Profile read the same copy.
  const source = bookingsResource(user.id);
  const bookingsState = useResource(source);
  // The cached latest bookings plus any older past games loaded with "Show older games".
  const older = useOlderBookings(bookingsState.data?.pastCursor);
  const bookings = useMemo(() => {
    const seen = new Set<string>();
    return [...(bookingsState.data?.bookings ?? []), ...older.items].filter((b) => {
      if (seen.has(b.id)) return false; // a later page may repeat a game
      seen.add(b.id);
      return true;
    });
  }, [bookingsState.data, older.items]);
  const isLoading = bookingsState.data === undefined && !bookingsState.error;
  const loadError = bookingsState.error ? 'We could not load your bookings. Check your connection and try again.' : '';
  const [refreshing, setRefreshing] = useState(false);
  const [action, setAction] = useState<{ booking: any; type: 'cancel' | 'reschedule' } | null>(null);
  const [updating, setUpdating] = useState(false);
  const [actionError, setActionError] = useState('');
  const [details, setDetails] = useState<BookingDetailsData | null>(null);
  const [tab, setTab] = useState<ListTab>('upcoming');

  useFocusEffect(useCallback(() => { void source.ensureFresh(); }, [source]));
  const refresh = async () => {
    setRefreshing(true);
    await source.refresh();
    setRefreshing(false);
  };

  const { upcoming, past: allPast } = useMemo(() => splitBookings(bookings, now), [bookings, now]);
  // Cricket bookings open for scoring now (30 minutes either side of a slot), and matches saved on this phone.
  const matchDay = useMemo(() => openForScoring(bookings, now), [bookings, now]);
  // Featured at the top: games that can be scored now (even just ended) and the next game.
  // The lists below leave them out, so nothing shows twice and the counts match the lists.
  const featured = useMemo(() => featuredGames(bookings, upcoming, matchDay.map((m) => m.key)), [bookings, upcoming, matchDay]);
  const featuredKeys = new Set(featured.map(bookingKey));
  const later = upcoming.filter((b) => !featuredKeys.has(bookingKey(b)));
  const past = allPast.filter((b) => !featuredKeys.has(bookingKey(b)));
  const savedMatches = useSavedMatches(user.id);
  const liveMatchFor = (key: string) => savedMatches.find((m) => m.bookingKey === key && m.status === 'live');
  const matchDayFor = (b: any) => matchDay.find((m) => m.key === bookingKey(b));
  const startMatch = (b: ScorableBooking) => router.push({
    pathname: '/match/new',
    params: { key: b.key, turf: b.turfName, court: b.courtName, start: b.startsAt, end: b.endsAt },
  });
  const openMatch = (id: string) => router.push({ pathname: '/match/[id]', params: { id } });
  /** Start or resume scoring a booking in its scoring window. */
  const scoreBooking = (b: ScorableBooking) => {
    const live = liveMatchFor(b.key);
    if (live) openMatch(live.id); else startMatch(b);
  };
  const ask = (booking: any, type: 'cancel' | 'reschedule') => { setActionError(''); setAction({ booking, type }); };

  // Reschedule / Cancel only before a game starts.
  const detailsUpcoming = details?.booking ? upcoming.includes(details.booking) && new Date(details.booking.slot?.startTimeUTC).getTime() > now : false;
  const detailsMatchDay = details?.booking ? matchDayFor(details.booking) : undefined;

  const confirmAction = async () => {
    if (!action) return;
    setUpdating(true);
    setActionError('');
    try {
      await bookingService.cancelMyBooking(action.booking.id);
      const { booking, type: kind } = action;
      setAction(null);
      if (kind === 'reschedule') {
        const turfId = booking.turfId || booking.turf?.id;
        const courtId = booking.courtId || booking.court?.id;
        if (turfId) router.push({ pathname: '/turf/[id]/book', params: courtId ? { id: turfId, courtId } : { id: turfId } });
        else router.push('/turfs');
      }
      void source.refresh();
    } catch (err) {
      console.error(err);
      setActionError(apiErrorMessage(err, 'We could not update this booking. Please try again.'));
    } finally {
      setUpdating(false);
    }
  };

  const showDetails = (booking: any) => setDetails({
    booking,
    turfName: booking.turf?.name || 'Turf booking',
    courtName: booking.court?.name || 'Court',
    location: booking.turf?.location,
    mapsUrl: booking.turf?.googleMapsUrl,
    date: booking.slot?.startTimeUTC,
    timeRange: slotTimeRange(booking.slot),
    amount: booking.totalAmount,
    bookingType: booking.bookingType,
  });

  const tabs: { value: ListTab; label: string }[] = [
    { value: 'upcoming', label: `Upcoming · ${later.length}` },
    { value: 'past', label: `Past · ${past.length}${older.hasMore ? '+' : ''}` },
    ...(savedMatches.length ? [{ value: 'matches' as const, label: `Matches · ${savedMatches.length}` }] : []),
  ];
  const activeTab: ListTab = tab === 'matches' && !savedMatches.length ? 'upcoming' : tab;

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={type.eyebrow}>My bookings</Text>
          <Display size={30} numberOfLines={1} style={{ marginTop: 2 }}>{user.name.split(' ')[0]}</Display>
        </View>
        <IconButton icon={UserRound} label="Profile" onPress={() => router.push('/profile')} bg={colors.surfaceHigh} />
      </View>

      {featured.map((game) => {
        const scoring = matchDayFor(game);
        const notStarted = new Date(game.slot?.startTimeUTC).getTime() > now;
        return (
          <View key={bookingKey(game)} style={{ marginTop: space.lg }}>
            <NextGameCard
              booking={game}
              now={now}
              label={gameMoment(game, now)}
              onOpen={() => showDetails(game)}
              match={scoring ? { live: !!liveMatchFor(scoring.key), onPress: () => scoreBooking(scoring) } : null}
              // A game that has started can't be moved or cancelled any more.
              actions={notStarted ? [
                { label: 'Reschedule', icon: RefreshCw, onPress: () => ask(game, 'reschedule') },
                { label: 'Cancel', icon: XCircle, onPress: () => ask(game, 'cancel') },
              ] : undefined}
            />
          </View>
        );
      })}

      {isLoading ? (
        <View style={{ marginTop: space.xl, gap: space.sm }}>
          <Skeleton height={44} radius={radius.md} />
          {[0, 1, 2].map((i) => <Skeleton key={i} height={68} radius={radius.md} />)}
        </View>
      ) : loadError ? (
        <View style={{ marginTop: space.lg }}><Alert message={loadError} /><Button title="Try again" variant="secondary" onPress={() => void source.refresh()} /></View>
      ) : bookings.length === 0 && !savedMatches.length ? (
        <EmptyState icon={TicketCheck} title="No bookings yet" message="Pick a turf and lock in your first slot." action={<Button title="Find a turf" onPress={() => router.push('/turfs')} />} />
      ) : (
        <>
          <Segmented options={tabs} value={activeTab} onChange={setTab} style={{ marginTop: space.xl, marginBottom: space.md }} />
          <FadeIn key={activeTab}>
            {activeTab === 'upcoming' ? (
              later.length ? later.map((b) => <BookingRow key={b.id} booking={b} upcoming onPress={() => showDetails(b)} />) : (
                <Text style={styles.listEmpty}>{featured.length ? 'Nothing else booked yet.' : 'No upcoming games.'}</Text>
              )
            ) : activeTab === 'past' ? (
              <>
                {past.length ? past.map((b) => <BookingRow key={b.id} booking={b} upcoming={false} onPress={() => showDetails(b)} />) : (
                  <Text style={styles.listEmpty}>Played and cancelled bookings show up here.</Text>
                )}
                {older.hasMore ? (
                  <Button
                    title={older.failed ? 'Could not load. Try again' : 'Show older games'}
                    variant="secondary"
                    small
                    loading={older.loading}
                    onPress={() => void older.loadMore()}
                    style={{ alignSelf: 'center', marginTop: space.sm }}
                  />
                ) : null}
              </>
            ) : (
              savedMatches.map((m) => <SavedMatchRow key={m.id} match={m} onPress={() => openMatch(m.id)} />)
            )}
          </FadeIn>
          <Button title="Book a turf" variant="secondary" onPress={() => router.push('/turfs')} style={{ marginTop: space.lg }} />
        </>
      )}

      <ConfirmDialog
        visible={Boolean(action)}
        title={action?.type === 'reschedule' ? 'Reschedule booking?' : 'Cancel booking?'}
        message={action?.type === 'reschedule'
          ? `Your current booking at ${action?.booking.turf?.name || 'this turf'} will be cancelled. You can then choose a new date and time.`
          : `Are you sure you want to cancel your booking at ${action?.booking.turf?.name || 'this turf'}?`}
        confirmLabel={updating ? 'Updating…' : action?.type === 'reschedule' ? 'Cancel & pick new slot' : 'Confirm cancellation'}
        cancelLabel="Go back"
        busy={updating}
        error={actionError}
        onConfirm={confirmAction}
        onCancel={() => setAction(null)}
      />
      <BookingDetailsSheet
        visible={Boolean(details)}
        data={details}
        onClose={() => setDetails(null)}
        action={details?.booking && (detailsMatchDay || detailsUpcoming) ? (
          <View style={{ gap: space.sm }}>
            {detailsMatchDay ? (
              <Button
                title={liveMatchFor(detailsMatchDay.key) ? 'Resume scoring' : 'Start match'}
                icon={Play}
                onPress={() => { setDetails(null); scoreBooking(detailsMatchDay); }}
              />
            ) : null}
            {detailsUpcoming ? (
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button title="Reschedule" icon={RefreshCw} variant="secondary" small style={{ flex: 1 }} onPress={() => { const b = details.booking; setDetails(null); ask(b, 'reschedule'); }} />
                <Button title="Cancel" icon={XCircle} variant="danger" small style={{ flex: 1 }} onPress={() => { const b = details.booking; setDetails(null); ask(b, 'cancel'); }} />
              </View>
            ) : null}
          </View>
        ) : undefined}
      />
    </Screen>
  );
}

const styles = createStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  listEmpty: { ...type.small, textAlign: 'center', paddingVertical: space.xl },
}));
