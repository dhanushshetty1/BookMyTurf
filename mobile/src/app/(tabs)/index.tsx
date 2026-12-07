import React, { useCallback, useMemo, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { ArrowRight, Building2, ChevronRight, LocateFixed, MapPin, Radio, Search } from 'lucide-react-native';
import { Alert, Button, Card, Display, EmptyState, IconButton, Input, Screen, SectionHeader } from '../../components/ui';
import { BookAgainCard } from '../../components/home/BookAgainCard';
import { NextGameCard } from '../../components/home/NextGameCard';
import { TurfCard, TurfCardSkeleton } from '../../components/turf/TurfCard';
import { SportIcon } from '../../components/ui/SportIcon';
import { colors, fonts, radius, space, type, createStyles } from '../../components/ui/theme';
import { useTheme } from '../../components/ui/useTheme';
import { brandMark } from '../../components/ui/brand';
import { openForScoring, useSavedMatches, type ScorableBooking } from '../../features/match-scoring';
import { bookingsResource, prefetchTurf, turfsResource, useResource } from '../../lib/appData';
import { useAppSelector } from '../../store';
import { bookAgainTarget, bookingKey, featuredGames, gameMoment, splitBookings } from '../../utils/bookings';
import { istClockTime, sportLabel } from '../../utils/format';
import { distanceKm } from '../../utils/geo';
import { HOME_SPORTS, venuesBySport } from '../../utils/home';
import { useNearMe } from '../../utils/useNearMe';
import { PlatformOfferBanner } from '../../components/offers/PlatformOfferBanner';
import { useNow } from '../../utils/useNow';
import { takeLoggedOutNote } from '../../lib/loggedOutNote';

const CAROUSEL_CARD_WIDTH = 300;

/**
 * Home dashboard, top to bottom: brand bar · your next game (logged in) · headline and
 * search · browse by sport · popular turfs · owner invite (logged out).
 */
export default function HomeScreen() {
  useTheme();
  const router = useRouter();
  const [loggedOutNote, setLoggedOutNote] = useState('');
  useFocusEffect(useCallback(() => {
    if (!takeLoggedOutNote()) return undefined;
    setLoggedOutNote('You’re logged out. See you on the turf soon.');
    const timer = setTimeout(() => setLoggedOutNote(''), 4000);
    return () => { clearTimeout(timer); setLoggedOutNote(''); };
  }, []));
  const now = useNow();
  const user = useAppSelector((s) => s.auth.user);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const { position, locating: isLocating, notice: locateNotice, locate: handleLocate } = useNearMe();

  // Last turfs and bookings show at once (kept on the phone) and refresh in the background.
  const turfsState = useResource(turfsResource);
  const bookingsSource = user ? bookingsResource(user.id) : null;
  const bookingsState = useResource(bookingsSource);
  const turfs = useMemo(() => turfsState.data ?? [], [turfsState.data]);
  const bookings = useMemo(() => bookingsState.data?.bookings ?? [], [bookingsState.data]);
  const isLoading = turfsState.data === undefined && !turfsState.error;
  const loadError = turfsState.error ? 'We could not load turf listings. Pull down to try again.' : '';

  // Bookings change elsewhere (a new booking, a cancellation): check again whenever Home is shown.
  useFocusEffect(useCallback(() => { void bookingsSource?.ensureFresh(); void turfsResource.ensureFresh(); }, [bookingsSource]));

  const query = searchTerm.trim().toLowerCase();
  const suggestions = query ? turfs.filter((t) => `${t.name} ${t.location}`.toLowerCase().includes(query)).slice(0, 5) : [];

  const featured = useMemo(() => turfs
    .map((t) => ({ turf: t, distance: distanceKm(position, t) }))
    .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))
    .slice(0, 8), [turfs, position]);

  const sportVenues = useMemo(() => venuesBySport(turfs), [turfs]);

  // Featured games, same rule as the Bookings tab: games that can be scored now (even just
  // ended) and the next game, one card each.
  const savedMatches = useSavedMatches(user?.id ?? null);
  const matchDay = useMemo(() => openForScoring(bookings, now), [bookings, now]);
  const games = useMemo(
    () => featuredGames(bookings, splitBookings(bookings, now).upcoming, matchDay.map((m) => m.key)),
    [bookings, now, matchDay],
  );

  // Book again: the venue, court and time the player books most, if it is still listed.
  const bookAgain = useMemo(() => {
    const target = bookAgainTarget(bookings, istClockTime);
    return target && turfs.some((t) => t.id === target.turfId) ? target : null;
  }, [bookings, turfs]);
  const bookAgainTurf = bookAgain ? turfs.find((t) => t.id === bookAgain.turfId) : null;

  const hasTurfs = !isLoading && !loadError && turfs.length > 0;

  const submitSearch = () => router.push({ pathname: '/turfs', params: query ? { search: searchTerm.trim() } : {} });
  // A venue opens straight on booking; its details are a tap away there.
  const openTurf = (id: string) => router.push({ pathname: '/turf/[id]/book', params: { id } });
  const retry = () => void turfsResource.refresh();
  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([turfsResource.refresh(), bookingsSource?.refresh()]);
    setRefreshing(false);
  };
  /** Start scoring a game in its scoring window, or resume the match already started. */
  const scoreMatch = (game: ScorableBooking, liveId?: string) => {
    if (liveId) { router.push({ pathname: '/match/[id]', params: { id: liveId } }); return; }
    router.push({ pathname: '/match/new', params: { key: game.key, turf: game.turfName, court: game.courtName, start: game.startsAt, end: game.endsAt } });
  };

  return (
    <Screen padded={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}>
      {/* Brand bar */}
      <View style={styles.header}>
        <Image source={brandMark()} style={styles.mark} resizeMode="contain" accessibilityLabel="TurfArena" />
        <View style={{ flex: 1 }}>
          <Text style={styles.brand}>TURF ARENA</Text>
          <Text style={type.small} numberOfLines={1}>{user ? `Hi ${user.name.split(' ')[0]}` : 'Sports turf booking'}</Text>
        </View>
        <IconButton icon={Radio} label="Watch a live match" onPress={() => router.push('/watch')} size={40} />
      </View>

      {/* Just logged out: a short note, gone after a few seconds */}
      <Alert message={loggedOutNote} tone="success" style={{ marginHorizontal: space.lg, marginTop: space.md }} />

      {/* Featured games: first thing on Home when there are any */}
      {games.length ? (
        <View style={[styles.section, { marginTop: space.lg, gap: space.md }]}>
          {games.map((game) => {
            const scoring = matchDay.find((m) => m.key === bookingKey(game));
            const liveId = scoring ? savedMatches.find((m) => m.bookingKey === scoring.key && m.status === 'live')?.id : undefined;
            return (
              <NextGameCard
                key={bookingKey(game)}
                booking={game}
                now={now}
                label={gameMoment(game, now)}
                onOpen={() => router.push('/account')}
                match={scoring ? { live: !!liveId, onPress: () => scoreMatch(scoring, liveId) } : null}
              />
            );
          })}
        </View>
      ) : null}

      {bookAgain && bookAgainTurf ? (
        <View style={[styles.section, { marginTop: games.length ? space.md : space.lg }]}>
          <BookAgainCard
            target={bookAgain}
            onPressIn={() => prefetchTurf(bookAgainTurf)}
            onPress={() => router.push({ pathname: '/turf/[id]/book', params: { id: bookAgain.turfId, courtId: bookAgain.courtId, at: bookAgain.time } })}
          />
        </View>
      ) : null}

      {/* Headline + search */}
      <View style={[styles.section, { marginTop: space.lg }]}>
        <Display size={30}>Find your <Text style={{ color: colors.accent }}>next game.</Text></Display>
        <View style={styles.searchRow}>
          <Input
            icon={Search}
            placeholder="Search turf or area"
            value={searchTerm}
            onChangeText={setSearchTerm}
            returnKeyType="search"
            onSubmitEditing={submitSearch}
            containerStyle={{ flex: 1, marginBottom: 0 }}
            accessibilityLabel="Search turfs by location or name"
          />
          <Pressable
            onPress={handleLocate}
            disabled={isLocating}
            style={({ pressed }) => [styles.nearMe, position && styles.nearMeActive, pressed && { opacity: 0.8 }]}
            accessibilityRole="button"
            accessibilityLabel={position ? 'Showing nearest turfs first' : 'Show turfs near me'}
            accessibilityState={{ selected: Boolean(position), busy: isLocating }}
          >
            <LocateFixed size={20} color={position ? colors.onAccent : colors.accent} />
          </Pressable>
        </View>
        {suggestions.length > 0 ? (
          <View style={styles.suggestions}>
            {suggestions.map((s, i) => (
              <Pressable
                key={s.id}
                onPress={() => openTurf(s.id)}
                style={({ pressed }) => [styles.suggestion, i === suggestions.length - 1 && { borderBottomWidth: 0 }, pressed && { backgroundColor: colors.surfaceHigh }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={type.h3} numberOfLines={1}>{s.name}</Text>
                  <Text style={type.small} numberOfLines={1}>{s.location}</Text>
                </View>
                <ArrowRight size={16} color={colors.accent} />
              </Pressable>
            ))}
          </View>
        ) : null}
        {isLocating || locateNotice || position ? (
          <Text style={[type.small, { marginTop: space.sm }, position && !locateNotice && { color: colors.accent }]}>
            {isLocating ? 'Finding turfs near you…' : locateNotice || 'Nearest turfs first.'}
          </Text>
        ) : null}
      </View>

      {/* The platform's offer (nothing when there is none) */}
      <PlatformOfferBanner style={{ marginHorizontal: space.lg, marginTop: space.lg }} />

      {/* Loading / error / no venues yet */}
      {!hasTurfs && !isLoading ? (
        <View style={styles.section}>
        {loadError ? (
          <Card>
            <Alert message={loadError} style={{ marginBottom: space.md }} />
            <Button title="Try again" variant="secondary" onPress={retry} />
          </Card>
        ) : turfs.length === 0 ? (
          <Card>
            <EmptyState icon={MapPin} title="No turfs yet" message="Venues will appear here as soon as owners list them. Pull down to refresh." />
          </Card>
        ) : null}
        </View>
      ) : null}

      {/* Sports */}
      <View style={styles.section}>
        <SectionHeader title="Browse by sport" />
        <View style={styles.sportGrid}>
          {HOME_SPORTS.map((sport) => {
            const label = sportLabel(sport);
            const venues = sportVenues[sport];
            return (
              <Pressable
                key={sport}
                onPress={() => router.push({ pathname: '/turfs', params: { sport: label } })}
                style={({ pressed }) => [styles.sportTile, pressed && styles.sportTilePressed]}
                accessibilityRole="button"
                accessibilityLabel={`${label}, ${venues} venue${venues === 1 ? '' : 's'}`}
              >
                <SportIcon name={sport} color={venues ? colors.accent : colors.muted} size={26} />
                <Text style={styles.sportLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>
                {hasTurfs ? (
                  <Text style={[styles.sportCount, venues > 0 && { color: colors.inkSoft }]} numberOfLines={1}>
                    {venues ? `${venues} venue${venues === 1 ? '' : 's'}` : 'None yet'}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Popular turfs (outlines while the very first list loads) */}
      {isLoading ? (
        <View style={styles.sectionFlush}>
          <SectionHeader eyebrow="Featured" title="Popular turfs" style={{ paddingHorizontal: space.lg }} />
          <View style={styles.carousel}><TurfCardSkeleton style={{ width: CAROUSEL_CARD_WIDTH }} /></View>
        </View>
      ) : null}
      {hasTurfs ? (
        <View style={styles.sectionFlush}>
          <SectionHeader
            eyebrow={position ? 'Closest to you' : 'Featured'}
            title="Popular turfs"
            right={<Button title="See all" small variant="ghost" iconRight={ChevronRight} onPress={() => router.push('/turfs')} />}
            style={{ paddingHorizontal: space.lg }}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={CAROUSEL_CARD_WIDTH + space.md}
            decelerationRate="fast"
            contentContainerStyle={styles.carousel}
          >
            {featured.map(({ turf, distance }) => (
              <TurfCard key={turf.id} turf={turf} now={now} distanceKm={distance} onPress={() => openTurf(turf.id)} style={{ width: CAROUSEL_CARD_WIDTH }} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* Owner invite */}
      {!user ? (
        <View style={styles.section}>
          <Pressable onPress={() => router.push('/owner-apply')} style={({ pressed }) => [styles.ownerCta, pressed && { opacity: 0.9 }]} accessibilityRole="button">
            <View style={styles.ownerIcon}><Building2 size={18} color={colors.accent} /></View>
            <View style={{ flex: 1 }}>
              <Text style={type.h3}>Own a turf?</Text>
              <Text style={type.small}>List it and manage courts, slots and bookings.</Text>
            </View>
            <ChevronRight size={20} color={colors.muted} />
          </Pressable>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = createStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.sm },
  mark: { width: 40, height: 23 },
  brand: { fontFamily: fonts.display, fontSize: 17, letterSpacing: 1.4, color: colors.ink },

  section: { paddingHorizontal: space.lg, marginTop: space.xl },
  sectionFlush: { marginTop: space.xl },

  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.lg },
  nearMe: {
    width: 52, height: 52, alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.primaryLine, backgroundColor: colors.mint,
  },
  nearMeActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  suggestions: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, marginTop: space.sm, overflow: 'hidden' },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },

  sportGrid: { flexDirection: 'row', gap: space.sm },
  sportTile: {
    flex: 1, alignItems: 'center', gap: 6, paddingVertical: space.md, paddingHorizontal: 2,
    backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
  },
  sportTilePressed: { borderColor: colors.accent, backgroundColor: colors.surfaceHigh },
  sportLabel: { fontFamily: fonts.condensed, fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', color: colors.inkSoft },
  sportCount: { fontFamily: fonts.body, fontSize: 10, color: colors.muted, marginTop: -2 },

  carousel: { paddingHorizontal: space.lg, gap: space.md },

  ownerCta: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  ownerIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
}));
