import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, MapPin, Navigation } from 'lucide-react-native';
import { colors, fonts, radius, SLANT, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { Skeleton } from '../ui';
import { Photo } from '../ui/Photo';
import { prefetchTurf } from '../../lib/appData';
import { venueCover } from '../../utils/imageUrl';
import { rupees } from '../../utils/format';
import type { Venue } from '../../utils/venueList';
import { CourtRow } from './CourtRow';
import { OfferTag } from '../offers/OfferTag';

const MAX_ROWS = 3;

/**
 * Turfs tab: one venue as one card. A photo banner with the name, area, distance and what
 * is open today; then its courts (a court set is one row) with sport, price and today's
 * open slots. The banner opens booking at the venue; a row opens booking on that court.
 */
export const VenueCard: React.FC<{ venue: Venue; onOpenVenue: () => void; onOpenCourt: (courtId: string) => void }> = ({ venue, onOpenVenue, onOpenCourt }) => {
  useTheme();
  const { turf, rows, openToday, fromPrice, distance } = venue;
  const shown = rows.slice(0, MAX_ROWS);
  const more = rows.length - shown.length;
  return (
    <View style={styles.card}>
      <Pressable onPress={onOpenVenue} onPressIn={() => prefetchTurf(turf)} accessibilityRole="button" accessibilityLabel={`Book at ${turf.name}, ${turf.location}`}>
        <View style={styles.banner}>
          <Photo uri={venueCover(turf)} />
          <LinearGradient colors={['rgba(6,20,14,0.35)', 'rgba(6,20,14,0)', colors.surfaceFade]} locations={[0, 0.3, 1]} style={StyleSheet.absoluteFill} />
          <View style={styles.bannerTop}>
            <View style={[styles.openTag, !openToday && styles.openTagFull]}>
              {openToday ? <View style={styles.liveDot} /> : null}
              <Text style={[styles.openTagText, !openToday && { color: colors.onPhotoSoft }]}>{openToday ? `${openToday} open today` : 'Full today'}</Text>
            </View>
            {distance != null && Number.isFinite(distance) ? (
              <View style={styles.distance}><Navigation size={11} color={colors.onPhotoAccent} /><Text style={styles.distanceText}>{distance.toFixed(1)} km</Text></View>
            ) : null}
          </View>
          <View style={styles.bannerBottom}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>{turf.name}</Text>
              <View style={styles.meta}>
                <MapPin size={12} color={colors.onPhotoSoft} />
                <Text style={[type.small, { color: colors.onPhotoSoft, flex: 1 }]} numberOfLines={1}>{turf.location}</Text>
              </View>
            </View>
            {fromPrice && rows.length > 1 ? (
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[type.label, { color: colors.onPhotoSoft }]}>From</Text>
                <Text style={styles.from}>{rupees(fromPrice)}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>

      {turf.offers?.length ? <View style={styles.offer}><OfferTag offers={turf.offers} /></View> : null}

      <View>
        {shown.map((row, i) => <CourtRow key={row.id} row={row} first={i === 0} showOpen={rows.length > 1} onPress={() => onOpenCourt(row.court.id)} onPressIn={() => prefetchTurf(turf)} />)}
        {more > 0 ? (
          <Pressable onPress={onOpenVenue} style={({ pressed }) => [styles.more, pressed && { backgroundColor: colors.surfaceHigh }]} accessibilityRole="button">
            <Text style={styles.moreText}>+{more} more court{more === 1 ? '' : 's'}</Text>
            <ChevronRight size={16} color={colors.accent} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

/** VenueCard's shape while the list loads. */
export const VenueCardSkeleton: React.FC = () => {
  useTheme();
  return (
    <View style={styles.card}>
      <Skeleton height={132} radius={0} />
      {[0, 1].map((i) => (
        <View key={i} style={[styles.skeletonRow, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
          <Skeleton width={34} height={34} radius={17} />
          <View style={{ flex: 1, gap: 6 }}>
            <Skeleton width="50%" height={14} />
            <Skeleton width="30%" height={12} />
          </View>
          <Skeleton width={64} height={20} />
        </View>
      ))}
    </View>
  );
};

const styles = createStyles(() => ({
  offer: { paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.xs },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', marginBottom: space.md },
  banner: { height: 132, backgroundColor: colors.surfaceHigh, justifyContent: 'space-between' },
  bannerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: space.sm + 2 },
  openTag: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primary, paddingHorizontal: 9, paddingVertical: 4, transform: [{ skewX: SLANT }] },
  openTagFull: { backgroundColor: colors.photoChip },
  openTagText: { fontFamily: fonts.condensedBlack, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.onAccent },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.onAccent },
  distance: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.photoChip, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  distanceText: { fontFamily: fonts.condensed, fontSize: 12, color: colors.onPhotoAccent },
  bannerBottom: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, paddingHorizontal: space.md, paddingBottom: space.sm },
  name: { fontFamily: fonts.display, fontSize: 21, letterSpacing: 0.3, textTransform: 'uppercase', color: colors.onPhoto },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  from: { fontFamily: fonts.display, fontSize: 18, color: colors.onPhotoAccent },

  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm + 2 },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: space.sm + 2, borderTopWidth: 1, borderTopColor: colors.border },
  moreText: { fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.accent },
}));
