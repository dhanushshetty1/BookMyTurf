import React from 'react';
import { Text, View } from 'react-native';
import { TicketPercent } from 'lucide-react-native';
import { colors, fonts, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { rupees } from '../../utils/format';
import type { SlotOffer } from '../../services/offers';
import { OfferPrice } from './OfferPrice';

/**
 * Inside a slot: a small offer mark and, when the discount is per slot, the price struck through
 * with the price after it. The terms are said once above the grid (HappyHourNote). `amount` is the
 * slot's price, shown beside the mark when the discount is for the whole booking (rows that show
 * prices pass it; grid tiles do not). `selected` for a selected (lime) tile. The checkout price is
 * the final word. Same as the website.
 */
export const SlotOfferPrice: React.FC<{ offer?: SlotOffer | null; bookingType: 'FULL' | 'HALF'; amount?: number | null; selected?: boolean }> = ({ offer, bookingType, amount, selected }) => {
  useTheme();
  if (!offer) return null;
  const price = bookingType === 'HALF' ? offer.HALF : offer.FULL;
  const ink = selected ? colors.onAccent : colors.accent;
  return (
    <View style={styles.row} accessibilityLabel={offer.label}>
      <TicketPercent size={13} color={ink} />
      {price?.after != null ? (
        <OfferPrice
          before={price.before}
          after={price.after}
          priceStyle={[styles.price, { color: ink }]}
          muted={selected ? colors.onAccent : undefined}
        />
      ) : amount != null ? <Text style={[styles.price, { color: selected ? colors.onAccent : colors.inkSoft }]}>{rupees(amount)}</Text> : null}
    </View>
  );
};

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  price: { fontFamily: fonts.bodyBold, fontSize: 12 },
}));
