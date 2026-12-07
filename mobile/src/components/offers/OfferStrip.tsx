import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronRight, TicketPercent } from 'lucide-react-native';
import { colors, fonts, radius, space, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import type { VenueOffer } from '../../services/offers';

/** A compact line near the top of the venue page: the best offer, and a tap down to all of them. */
export const OfferStrip: React.FC<{ offers: VenueOffer[]; onPress: () => void }> = ({ offers, onPress }) => {
  useTheme();
  if (!offers.length) return null;
  const [top] = offers;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.strip, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel={`${top.headline}. ${offers.length > 1 ? `View all ${offers.length} offers` : 'Offer details'}`}
    >
      <TicketPercent size={16} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={styles.text} numberOfLines={1}>{top.headline}</Text>
        {top.title !== top.headline ? <Text style={styles.sub} numberOfLines={1}>{top.title}</Text> : null}
      </View>
      <Text style={styles.more}>{offers.length > 1 ? `All ${offers.length}` : 'Details'}</Text>
      <ChevronRight size={16} color={colors.accent} />
    </Pressable>
  );
};

const styles = createStyles(() => ({
  strip: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm + 2,
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.primaryLine, backgroundColor: colors.mint,
  },
  text: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  sub: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.muted },
  more: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.accent },
}));
