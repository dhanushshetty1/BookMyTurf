import React from 'react';
import { Pressable, ScrollView, Text, View, type LayoutChangeEvent } from 'react-native';
import { Copy, TicketPercent } from 'lucide-react-native';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import type { VenueOffer } from '../../services/offers';
import { useOfferCopy } from './useOfferCopy';

/** The venue's offers (and the platform's), on the venue page. Nothing shows when there are none. Same as the website. */
export const VenueOffers: React.FC<{ offers: VenueOffer[]; onLayout?: (event: LayoutChangeEvent) => void }> = ({ offers, onLayout }) => {
  useTheme();
  const { copied, copy } = useOfferCopy();

  if (!offers.length) return null;

  return (
    <View onLayout={onLayout}>
      <View style={styles.head}>
        <TicketPercent size={18} color={colors.accent} />
        <Text style={styles.title}>Offers for you</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {offers.map((offer) => (
          <View key={offer.id} style={styles.card}>
            <Text style={styles.kind}>{offer.fromPlatform ? 'TurfArena offer' : 'Venue offer'}</Text>
            <Text style={type.h3} numberOfLines={1}>{offer.title}</Text>
            <Text style={[type.body, { color: colors.ink }]}>{offer.summary}</Text>
            {offer.conditions.length ? <Text style={type.small}>{offer.conditions.join(' · ')}</Text> : null}
            {offer.code ? (
              <Pressable onPress={() => void copy(offer.code!)} accessibilityRole="button" accessibilityLabel={`Copy code ${offer.code}`} style={styles.code}>
                <Text style={styles.codeText}>{offer.code}</Text>
                <Copy size={13} color={colors.accent} />
                {copied === offer.code ? <Text style={[type.small, { color: colors.accent }]}>Copied</Text> : null}
              </Pressable>
            ) : <Text style={[type.small, { color: colors.accent }]}>Applied automatically at checkout</Text>}
          </View>
        ))}
      </ScrollView>
      <Text style={[type.small, { marginTop: space.sm }]}>One offer per booking: the one that saves you most is applied for you.</Text>
    </View>
  );
};

const styles = createStyles(() => ({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xl, marginBottom: space.md },
  title: { fontFamily: fonts.display, fontSize: 21, letterSpacing: 0.4, textTransform: 'uppercase', color: colors.ink },
  kind: { fontFamily: fonts.condensed, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.accent },
  card: { width: 240, gap: 4, padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.primaryLine, backgroundColor: colors.mint },
  code: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, marginTop: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent },
  codeText: { fontFamily: fonts.bodyBold, fontSize: 14, letterSpacing: 1.5, color: colors.ink },
}));
