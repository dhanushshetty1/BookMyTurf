import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CalendarCheck, Search } from 'lucide-react-native';
import { Alert, Button, Display, EmptyState, GlowBackground, Input } from '../../components/ui';
import { VenueCard, VenueCardSkeleton } from '../../components/turf/VenueCard';
import { turfsResource, useResource } from '../../lib/appData';
import { SportIcon } from '../../components/ui/SportIcon';
import { colors, fonts, radius, space, type, createStyles } from '../../components/ui/theme';
import { useTheme } from '../../components/ui/useTheme';
import { sportLabel } from '../../utils/format';
import { HOME_SPORTS, venuesBySport, type HomeSport } from '../../utils/home';
import { useNearMe } from '../../utils/useNearMe';
import { useNow } from '../../utils/useNow';
import { venueList, type VenueSort } from '../../utils/venueList';
import { PlatformOfferBanner } from '../../components/offers/PlatformOfferBanner';

const SORTS: { value: VenueSort; label: string }[] = [
  { value: 'recommended', label: 'Open today' },
  { value: 'nearest', label: 'Nearest' },
  { value: 'price', label: 'Lowest price' },
];

/** A sport filter chip: icon, name and how many venues have it ("All" has no icon). */
const SportChip: React.FC<{ sport: HomeSport | 'All'; active: boolean; count: number | null; onPress: () => void }> = ({ sport, active, count, onPress }) => {
  useTheme();
  const label = sport === 'All' ? 'All' : sportLabel(sport);
  const fg = active ? colors.onAccent : colors.ink;
  const none = count === 0 && !active; // no venue has it yet: dimmed, still tappable
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.chip, active && styles.chipActive, none && { opacity: 0.45 }, pressed && !active && { borderColor: colors.primaryLine }]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${label}${count !== null ? `, ${count} venue${count === 1 ? '' : 's'}` : ''}`}
    >
      {sport !== 'All' ? <SportIcon name={sport} color={active ? colors.onAccent : colors.accent} size={16} strokeWidth={2} /> : null}
      <Text style={[styles.chipText, { color: fg }]}>{label}</Text>
      {count ? <Text style={[styles.chipCount, active && { color: colors.onAccent }]}>{count}</Text> : null}
    </Pressable>
  );
};

/** Turfs tab: every venue as one card with its courts, filtered by sport and search, sorted. */
export default function TurfsScreen() {
  useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ search?: string; sport?: string }>();
  const now = useNow();
  const near = useNearMe();
  // Same list as Home: the last copy shows at once and refreshes in the background.
  const turfsState = useResource(turfsResource);
  const turfs = useMemo(() => turfsState.data ?? [], [turfsState.data]);
  const isLoading = turfsState.data === undefined && !turfsState.error;
  const loadError = turfsState.error ? 'We could not load turfs. Check your connection and try again.' : '';
  const [refreshing, setRefreshing] = useState(false);
  const [activeSport, setActiveSport] = useState(params.sport || 'All');
  const [searchTerm, setSearchTerm] = useState(params.search || '');
  const [sort, setSort] = useState<VenueSort>('recommended');

  // Adopt new ?search= / ?sport= params (e.g. from Home) without an effect.
  const [lastParams, setLastParams] = useState({ search: params.search, sport: params.sport });
  if (params.search !== lastParams.search || params.sport !== lastParams.sport) {
    setLastParams({ search: params.search, sport: params.sport });
    if (params.search !== lastParams.search) setSearchTerm(params.search || '');
    if (params.sport !== lastParams.sport) setActiveSport(params.sport || 'All');
  }

  const refresh = async () => {
    setRefreshing(true);
    await turfsResource.refresh();
    setRefreshing(false);
  };

  const venues = useMemo(
    () => venueList(turfs, { sport: activeSport, query: searchTerm, sort, now, position: near.position }),
    [turfs, activeSport, searchTerm, sort, now, near.position],
  );
  const sportVenues = useMemo(() => venuesBySport(turfs), [turfs]);
  const filtered = activeSport !== 'All' || searchTerm.trim() !== '';

  const pickSort = async (next: VenueSort) => {
    if (next !== 'nearest') { near.dismiss(); setSort(next); return; }
    if (!near.position && !(await near.locate())) return; // stays on the current sort; the notice says why
    setSort(next);
  };
  const clearFilters = () => { setActiveSport('All'); setSearchTerm(''); };
  // A venue opens straight on booking (its usual or only court); a court row on that court.
  const openTurf = (id: string, courtId?: string) => router.push({ pathname: '/turf/[id]/book', params: courtId ? { id, courtId } : { id } });

  const header = (
    <View style={{ marginBottom: space.md }}>
      <Text style={type.eyebrow}>Find your court</Text>
      <Display size={30} style={{ marginTop: 2 }}>Turfs</Display>

      <Input
        icon={Search}
        placeholder="Turf, court, sport or area…"
        value={searchTerm}
        onChangeText={setSearchTerm}
        returnKeyType="search"
        containerStyle={{ marginTop: space.lg, marginBottom: 0 }}
        accessibilityLabel="Search by turf, court, sport or area"
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
        {(['All', ...HOME_SPORTS] as const).map((sport) => {
          const label = sport === 'All' ? 'All' : sportLabel(sport);
          return (
            <SportChip
              key={sport}
              sport={sport}
              active={activeSport === label}
              count={sport === 'All' || isLoading ? null : sportVenues[sport]}
              onPress={() => setActiveSport(label)}
            />
          );
        })}
      </ScrollView>

      <View style={styles.sortRow}>
        <Text style={type.label}>Sort</Text>
        {SORTS.map((s) => (
          <Pressable
            key={s.value}
            onPress={() => { void pickSort(s.value); }}
            style={[styles.sort, sort === s.value && styles.sortActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: sort === s.value, busy: s.value === 'nearest' && near.locating }}
          >
            <Text style={[styles.sortText, sort === s.value && { color: colors.accent }]}>
              {s.value === 'nearest' && near.locating ? 'Locating…' : s.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {near.notice ? <Text style={[type.small, styles.notice]}>{near.notice}</Text> : null}
      <PlatformOfferBanner style={{ marginTop: space.sm, marginBottom: space.md }} />
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <GlowBackground />
      <FlatList
        data={isLoading || loadError ? [] : venues}
        keyExtractor={(v) => v.turf.id}
        contentContainerStyle={{ padding: space.lg, paddingBottom: 48 }}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
        ListEmptyComponent={isLoading ? <><VenueCardSkeleton /><VenueCardSkeleton /></> : loadError ? (
          <View><Alert message={loadError} /><Button title="Try again" onPress={() => void turfsResource.refresh()} /></View>
        ) : (
          <EmptyState
            icon={CalendarCheck}
            title={turfs.length === 0 ? 'No venues yet' : 'No courts found'}
            message={turfs.length === 0 ? 'Please check back later for bookable courts.' : 'Try another sport or search term.'}
            action={filtered ? <Button title="Clear filters" variant="secondary" onPress={clearFilters} /> : undefined}
          />
        )}
        renderItem={({ item }) => (
          <VenueCard venue={item} onOpenVenue={() => openTurf(item.turf.id)} onOpenCourt={(courtId) => openTurf(item.turf.id, courtId)} />
        )}
      />
    </SafeAreaView>
  );
}

const styles = createStyles(() => ({

  chipScroll: { marginTop: space.md, marginHorizontal: -space.lg },
  chips: { gap: space.sm, paddingHorizontal: space.lg },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12,
    borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 0.8, textTransform: 'uppercase' },
  chipCount: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.muted },

  sortRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.md },
  sort: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.sm },
  sortActive: { backgroundColor: colors.mint },
  notice: { marginTop: space.xs, color: colors.warning },
  sortText: { fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.muted },
}));
