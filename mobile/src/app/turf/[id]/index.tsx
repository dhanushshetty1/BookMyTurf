import React, { useRef, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, Share, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bath, CalendarClock, Car, CheckCircle, Clock, Coffee, MapPin, Navigation, Phone, Wifi, type LucideIcon } from 'lucide-react-native';
import { Button, Chip, EmptyState, Skeleton } from '../../../components/ui';
import { TurfHero } from '../../../components/turf/TurfHero';
import { CourtRow } from '../../../components/turf/CourtRow';
import { VenueOffers } from '../../../components/offers/VenueOffers';
import { OfferStrip } from '../../../components/offers/OfferStrip';
import { useVenueOffers } from '../../../components/offers/useVenueOffers';
import { BookingBar, BOOKING_BAR_HEIGHT } from '../../../components/booking/BookingBar';
import { colors, fonts, radius, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { turfResource, turfsResource, useResource } from '../../../lib/appData';
import { apiErrorMessage } from '../../../services/api';
import { formatTime, rupees, sportLabel } from '../../../utils/format';
import { matchesSport, venueCourtRows } from '../../../utils/venueList';
import { useNow } from '../../../utils/useNow';

const facilityIcon = (facility: string): LucideIcon => {
  const f = facility.toLowerCase();
  if (f.includes('parking')) return Car;
  if (f.includes('washroom') || f.includes('toilet')) return Bath;
  if (f.includes('cafeteria') || f.includes('food')) return Coffee;
  if (f.includes('wifi')) return Wifi;
  return CheckCircle;
};

/**
 * The venue page: photos, where it is, opening hours, facilities and its courts with today's
 * prices. Opened from the booking screen's venue name; a court or "Book a slot" returns to
 * booking (`/turf/[id]/book`).
 */
export default function VenueScreen() {
  useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const [refreshing, setRefreshing] = useState(false);
  const [sport, setSport] = useState('All');
  // The offer strip near the top scrolls down to the offers list.
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const offersY = useRef(0);
  const venueOffers = useVenueOffers(id);

  // The turf (often already loaded when its card was touched) and its card from the list for
  // an instant header while it loads.
  const source = turfResource(id ?? '');
  const { data: turf, error } = useResource(source);
  const preview = useResource(turfsResource, { fetch: false }).data?.find((t: any) => t.id === id);

  // Back to the booking screen this page was opened from (on the chosen court), or open it.
  const book = (courtId?: string) => router.dismissTo({ pathname: '/turf/[id]/book', params: courtId ? { id: id!, courtId } : { id: id! } });

  if (!turf) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <TurfHero turf={preview} topInset={insets.top} onBack={() => router.back()} />
        <View style={[styles.content, { gap: space.md, marginTop: space.md }]}>
          {error ? (
            <>
              <EmptyState icon={MapPin} title="We could not open this turf" message={apiErrorMessage(error, 'Failed to load turf details.')} />
              <Button title="Try again" onPress={() => void source.refresh()} />
              <Button title="Browse turfs" variant="secondary" onPress={() => router.replace('/turfs')} />
            </>
          ) : (
            <>
              <Skeleton height={130} radius={radius.lg} />
              <Skeleton width="40%" height={24} />
              <Skeleton height={170} radius={radius.lg} />
            </>
          )}
        </View>
      </View>
    );
  }

  const rows = venueCourtRows(turf, now);
  const sports = ['All', ...Array.from(new Set(rows.map((r) => r.type).filter(Boolean)))];
  const shownRows = rows.filter((r) => matchesSport(r.type, sport));
  const prices = rows.map((r) => r.price).filter((p) => p > 0);
  const fromPrice = prices.length ? Math.min(...prices) : null;

  const share = () => Share.share({ title: turf.name, message: `Check out ${turf.name} (${turf.location}) on TurfArena!${turf.googleMapsUrl ? `\n${turf.googleMapsUrl}` : ''}` }).catch(() => undefined);
  const open = (url: string) => Linking.openURL(url).catch(() => undefined);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: (rows.length ? BOOKING_BAR_HEIGHT : 0) + Math.max(insets.bottom, space.md) + space.xl }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await source.refresh(); setRefreshing(false); }} tintColor={colors.accent} />}
      >
        <TurfHero turf={turf} topInset={insets.top} onBack={() => router.back()} onShare={share} />

        <View style={styles.content}>
          {venueOffers.length ? (
            <View style={{ marginBottom: space.md }}>
              <OfferStrip offers={venueOffers} onPress={() => scrollRef.current?.scrollTo({ y: Math.max(0, offersY.current - space.lg), animated: true })} />
            </View>
          ) : null}

          {/* Where and when */}
          <View style={styles.card}>
            <View style={styles.line}>
              <MapPin size={16} color={colors.accent} />
              <Text style={[type.body, styles.lineText]}>{turf.address || turf.location}</Text>
              {turf.googleMapsUrl ? (
                <Pressable
                  onPress={() => open(turf.googleMapsUrl)}
                  style={({ pressed }) => [styles.pill, pressed && { opacity: 0.8 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Get directions"
                  hitSlop={6}
                >
                  <Navigation size={14} color={colors.onAccent} />
                  <Text style={styles.pillText}>Directions</Text>
                </Pressable>
              ) : null}
            </View>
            {turf.openingTime && turf.closingTime ? (
              <View style={[styles.line, styles.divider]}>
                <Clock size={16} color={colors.accent} />
                <Text style={[type.body, styles.lineText]}>Open {formatTime(turf.openingTime)} – {formatTime(turf.closingTime)}</Text>
              </View>
            ) : null}
            {turf.contactNumber ? (
              <Pressable
                onPress={() => open(`tel:${turf.contactNumber}`)}
                style={({ pressed }) => [styles.line, styles.divider, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={`Call ${turf.name}`}
              >
                <Phone size={16} color={colors.accent} />
                <Text style={[type.body, styles.lineText]}>{turf.contactNumber}</Text>
                <Text style={styles.link}>Call</Text>
              </Pressable>
            ) : null}
          </View>

          {/* Courts: each opens booking on that court */}
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>Courts</Text>
            {rows.length ? <Text style={type.label}>Today’s prices</Text> : null}
          </View>
          {rows.length ? (
            <>
              {sports.length > 2 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
                  {sports.map((s) => <Chip key={s} label={s === 'All' ? 'All' : sportLabel(s)} active={sport === s} onPress={() => setSport(s)} />)}
                </ScrollView>
              ) : null}
              <View style={styles.card}>
                {shownRows.map((row, i) => <CourtRow key={row.id} row={row} first={i === 0} onPress={() => book(row.court.id)} />)}
              </View>
            </>
          ) : (
            <View style={[styles.card, { padding: space.lg }]}>
              <EmptyState icon={Clock} title="Closed for online booking" message="The owner has temporarily closed all courts here. Check back later or choose another turf." />
            </View>
          )}

          <VenueOffers offers={venueOffers} onLayout={(event) => { offersY.current = event.nativeEvent.layout.y; }} />

          {/* Facilities */}
          {turf.facilities?.length ? (
            <>
              <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Facilities</Text></View>
              <View style={styles.facilities}>
                {turf.facilities.map((f: string) => <Chip key={f} label={f} icon={facilityIcon(f)} />)}
              </View>
            </>
          ) : null}
        </View>
      </ScrollView>

      {rows.length ? (
        <BookingBar
          label="From · per hour"
          value={fromPrice ? rupees(fromPrice) : '—'}
          action={{
            title: 'Book a slot',
            icon: CalendarClock,
            // One court: straight to it. Several: the booking screen opens on your usual court, or asks.
            onPress: () => book(rows.length === 1 ? rows[0].court.id : undefined),
          }}
        />
      ) : null}
    </View>
  );
}

const styles = createStyles(() => ({
  content: { paddingHorizontal: space.lg },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md, paddingHorizontal: space.md },
  lineText: { flex: 1, color: colors.ink, fontSize: 14 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.primary },
  pillText: { fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.onAccent },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.accent },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: space.xl, marginBottom: space.md },
  sectionTitle: { fontFamily: fonts.display, fontSize: 21, letterSpacing: 0.4, textTransform: 'uppercase', color: colors.ink },
  filters: { gap: space.sm, paddingBottom: space.md },
  facilities: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
}));
