import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MapPin, Navigation } from 'lucide-react-native';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { Badge, Skeleton } from '../ui';
import { Photo } from '../ui/Photo';
import { prefetchTurf } from '../../lib/appData';
import { venueCover } from '../../utils/imageUrl';
import { rupees, sportLabel } from '../../utils/format';
import { openSlotCount, todayRates } from '../../utils/pricing';
import { OfferTag } from '../offers/OfferTag';

/** Image-led turf card: photo fading into the night background, name in Anton, lime price. */
export const TurfCard: React.FC<{ turf: any; now: number; onPress: () => void; distanceKm?: number | null; style?: StyleProp<ViewStyle> }> = ({ turf, now, onPress, distanceKm, style }) => {
  useTheme();
  const activeCourts = (turf.courts || []).filter((c: any) => c.status === 'ACTIVE');
  const sports = Array.from(new Set(activeCourts.map((c: any) => c.type).filter(Boolean))).slice(0, 2) as string[];
  const rates = todayRates(turf, now);
  const slots = activeCourts.reduce((total: number, court: any) => total + openSlotCount(court, now), 0);

  return (
    <Pressable onPress={onPress} onPressIn={() => prefetchTurf(turf)} style={({ pressed }) => [styles.card, pressed && { transform: [{ scale: 0.98 }] }, style]} accessibilityRole="button" accessibilityLabel={`Book at ${turf.name}`}>
      <View style={styles.imageWrap}>
        <Photo uri={venueCover(turf)} />
        <LinearGradient colors={['rgba(6,20,14,0.15)', 'rgba(6,20,14,0)', colors.surfaceFade]} locations={[0, 0.35, 1]} style={StyleSheet.absoluteFill} />
        <View style={styles.topRow}>
          <View style={{ flexDirection: 'row', gap: 4, flexShrink: 1 }}>
            {sports.map((sport) => <Badge key={sport} label={sportLabel(sport)} tone="photo" />)}
          </View>
          {slots > 0 ? <Badge label={`${slots} open`} tone="primary" /> : <Badge label="Full" tone="danger" />}
        </View>
        <View style={styles.titleBlock}>
          <Text style={styles.name} numberOfLines={1}>{turf.name}</Text>
          <View style={styles.meta}>
            <MapPin size={13} color={colors.onPhotoSoft} />
            <Text style={[type.small, { color: colors.onPhotoSoft, flex: 1 }]} numberOfLines={1}>{turf.location}</Text>
            {distanceKm != null && Number.isFinite(distanceKm) ? (
              <View style={styles.meta}><Navigation size={12} color={colors.onPhotoAccent} /><Text style={[type.small, { color: colors.onPhotoAccent }]}>{distanceKm.toFixed(1)} km</Text></View>
            ) : null}
          </View>
        </View>
      </View>
      <View style={styles.footer}>
        <View>
          <Text style={type.label}>Full court today</Text>
          <Text style={styles.price}>{rates.fullCourt !== null ? `${rupees(rates.fullCourt)}` : '—'}<Text style={styles.per}> /hr</Text></Text>
        </View>
        {rates.halfCourt !== null ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={type.label}>Half court</Text>
            <Text style={[styles.price, { color: colors.ink, fontSize: 18 }]}>{rupees(rates.halfCourt)}<Text style={styles.per}> /hr</Text></Text>
          </View>
        ) : null}
      </View>
      {turf.offers?.length ? <View style={styles.offer}><OfferTag offers={turf.offers} /></View> : null}
    </Pressable>
  );
};

/** TurfCard's shape while the list loads. */
export const TurfCardSkeleton: React.FC<{ style?: StyleProp<ViewStyle> }> = ({ style }) => {
  useTheme();
  return (
    <View style={[styles.card, style]}>
      <Skeleton height={190} radius={0} />
      <View style={[styles.footer, { gap: space.sm, alignItems: 'center' }]}>
        <Skeleton width="45%" height={26} />
        <Skeleton width="25%" height={20} />
      </View>
    </View>
  );
};

const styles = createStyles(() => ({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  imageWrap: { height: 190, backgroundColor: colors.surfaceHigh, justifyContent: 'space-between' },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: space.md, gap: space.sm },
  titleBlock: { paddingHorizontal: space.md, paddingBottom: space.sm },
  name: { fontFamily: fonts.display, fontSize: 24, letterSpacing: 0.4, textTransform: 'uppercase', color: colors.onPhoto },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingHorizontal: space.md, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  price: { fontFamily: fonts.display, fontSize: 22, color: colors.accent, marginTop: 2 },
  per: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.muted },
  offer: { paddingHorizontal: space.md, paddingBottom: space.md, marginTop: -space.xs },
}));
