import React from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { TicketPercent } from 'lucide-react-native';
import { colors, fonts, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { rupees } from '../../utils/format';

/** "You saved Rs 200 · Weekday mornings" under a booking's amount. Nothing when there was no offer. */
export const SavedLine: React.FC<{ amount?: number | null; title?: string | null; style?: StyleProp<ViewStyle> }> = ({ amount, title, style }) => {
  useTheme();
  if (!amount || amount <= 0) return null;
  return (
    <View style={[styles.row, style]}>
      <TicketPercent size={14} color={colors.accent} />
      <Text style={styles.text} numberOfLines={2}>
        You saved <Text style={styles.strong}>{rupees(amount)}</Text>{title ? ` · ${title}` : ''}
      </Text>
    </View>
  );
};

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  text: { flexShrink: 1, fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.accent },
  strong: { fontFamily: fonts.bodyBold },
}));
