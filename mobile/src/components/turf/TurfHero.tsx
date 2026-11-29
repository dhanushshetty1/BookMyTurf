import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowLeft, MapPin, Share2 } from 'lucide-react-native';
import { Display, IconButton, TurfStatusBadge } from '../ui';
import { Photo } from '../ui/Photo';
import { colors, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { venueCover } from '../../utils/imageUrl';

/**
 * The turf page header: cover photo, name and area, with back (and share once the turf is
 * loaded). Takes the list's copy of the turf while the full one loads, or none.
 */
export const TurfHero: React.FC<{ turf?: any; topInset: number; onBack: () => void; onShare?: () => void }> = ({ turf, topInset, onBack, onShare }) => {
  useTheme();
  return (
    <View style={styles.hero}>
      {turf ? <Photo uri={venueCover(turf)} label={`${turf.name} photo`} /> : null}
      <LinearGradient colors={['rgba(6,20,14,0.55)', 'rgba(6,20,14,0.05)', colors.bgFade, colors.heroEnd]} locations={[0, 0.3, 0.78, 1]} style={StyleSheet.absoluteFill} />
      <View style={[styles.topBar, { top: topInset + space.sm }]}>
        <IconButton icon={ArrowLeft} label="Go back" onPress={onBack} />
        {onShare ? <IconButton icon={Share2} label="Share turf" onPress={onShare} /> : null}
      </View>
      {turf ? (
        <View style={styles.heroText}>
          {/* Only a status worth knowing (closed, maintenance); an open venue needs no badge. */}
          {turf.status && turf.status !== 'ACTIVE' ? <TurfStatusBadge status={turf.status} style={{ alignSelf: 'flex-start', marginBottom: space.sm }} /> : null}
          <Display size={32} numberOfLines={2} color={colors.onPhoto}>{turf.name}</Display>
          <View style={styles.heroMeta}>
            <MapPin size={13} color={colors.onPhotoSoft} />
            <Text style={[type.small, { color: colors.onPhotoSoft, flex: 1 }]} numberOfLines={1}>{turf.location}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = createStyles(() => ({
  hero: { height: 260, backgroundColor: colors.surfaceHigh, justifyContent: 'flex-end' },
  topBar: { position: 'absolute', left: space.lg, right: space.lg, flexDirection: 'row', justifyContent: 'space-between' },
  heroText: { paddingHorizontal: space.lg, paddingBottom: space.md },
  heroMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
}));
