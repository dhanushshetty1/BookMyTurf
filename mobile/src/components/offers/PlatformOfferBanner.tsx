import React, { useEffect, useState } from 'react';
import { Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Copy, TicketPercent } from 'lucide-react-native';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { useAppSelector } from '../../store';
import { offerService, type VenueOffer } from '../../services/offers';
import { useOfferCopy } from './useOfferCopy';

/**
 * One slim card for the platform's offer at every venue ("Rs 101 off your first booking"). Signed in,
 * only offers the player can still get. Nothing shows when there are none. Same as the website.
 */
export const PlatformOfferBanner: React.FC<{ style?: StyleProp<ViewStyle> }> = ({ style }) => {
  useTheme();
  const userId = useAppSelector((s) => s.auth.user?.id ?? null);
  const [offers, setOffers] = useState<VenueOffer[]>([]);
  const { copied, copy } = useOfferCopy();

  useEffect(() => {
    let current = true;
    offerService.platformOffers()
      .then((list) => { if (current) setOffers(list); })
      .catch(() => { if (current) setOffers([]); /* offers are extra: the screen works without them */ });
    return () => { current = false; };
  }, [userId]);

  const offer = offers[0];
  if (!offer) return null;

  return (
    <View style={[styles.banner, style]} accessibilityRole="summary">
      <View style={styles.icon}><TicketPercent size={20} color={colors.accent} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.h3} numberOfLines={1}>{offer.title}</Text>
        <Text style={type.small} numberOfLines={2}>{offer.summary}{offer.code ? '' : ' · applied at checkout'}</Text>
      </View>
      {offer.code ? (
        <Pressable onPress={() => void copy(offer.code!)} accessibilityRole="button" accessibilityLabel={`Copy code ${offer.code}`} style={styles.code} hitSlop={6}>
          <Text style={styles.codeText}>{copied === offer.code ? 'Copied' : offer.code}</Text>
          <Copy size={12} color={colors.accent} />
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = createStyles(() => ({
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md,
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.primaryLine, backgroundColor: colors.surface,
  },
  icon: { width: 38, height: 38, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mint },
  code: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 5,
    borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent,
  },
  codeText: { fontFamily: fonts.bodyBold, fontSize: 13, letterSpacing: 1.2, color: colors.ink },
}));
