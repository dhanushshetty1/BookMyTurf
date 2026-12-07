import React from 'react';
import { Text, View } from 'react-native';
import { TicketPercent } from 'lucide-react-native';
import { colors, fonts, radius, space, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { offersForSport, type OfferHeadline } from '../../services/offers';

/**
 * One quiet line about a venue's best offer on a venue card: "20% off · Mon–Fri 6–10 am  +1 more".
 * Pass a sport to show only offers for that court. Nothing shows when there are none. Same as the website.
 */
export const OfferTag: React.FC<{ offers?: OfferHeadline[]; sport?: string | null }> = ({ offers, sport }) => {
  useTheme();
  const fitting = sport === undefined ? offers || [] : offersForSport(offers, sport);
  if (!fitting.length) return null;
  const more = fitting.length - 1;
  return (
    <View style={styles.tag} accessibilityLabel={`Offer: ${fitting[0].text}${more ? `, and ${more} more` : ''}`}>
      <TicketPercent size={14} color={colors.accent} />
      <Text style={styles.text} numberOfLines={1}>{fitting[0].text}</Text>
      {more > 0 ? <Text style={styles.more}>+{more} more</Text> : null}
    </View>
  );
};

const styles = createStyles(() => ({
  tag: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', gap: 6,
    paddingHorizontal: space.sm + 2, paddingVertical: 4, borderRadius: radius.pill,
    borderWidth: 1, borderColor: colors.primaryLine, backgroundColor: colors.mint,
  },
  text: { flexShrink: 1, fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink },
  more: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.muted },
}));
