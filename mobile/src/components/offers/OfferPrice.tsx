import React from 'react';
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { colors, fonts, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { rupees } from '../../utils/format';

/**
 * A price after an offer: the price before struck through, then the price to pay
 * ("Rs 500 Rs 399"). Without a saving, just the price. `priceStyle` sizes and colours the price
 * to pay; `muted` colours the struck price (e.g. on a lime tile). Same as the website's OfferPrice.
 */
export const OfferPrice: React.FC<{
  before: number;
  after: number;
  priceStyle?: StyleProp<TextStyle>;
  muted?: string;
  style?: StyleProp<ViewStyle>;
}> = ({ before, after, priceStyle, muted, style }) => {
  useTheme();
  const saving = after < before;
  return (
    <View style={[styles.row, style]} accessible accessibilityLabel={saving ? `${rupees(after)}, was ${rupees(before)}` : rupees(after)}>
      {saving ? <Text style={[styles.was, muted ? { color: muted } : null]} numberOfLines={1}>{rupees(before)}</Text> : null}
      <Text style={[styles.now, priceStyle]} numberOfLines={1}>{rupees(after)}</Text>
    </View>
  );
};

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 5, flexWrap: 'wrap' },
  was: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.muted, textDecorationLine: 'line-through' },
  now: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
}));
