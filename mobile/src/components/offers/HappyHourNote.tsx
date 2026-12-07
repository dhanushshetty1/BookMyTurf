import React from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { TicketPercent } from 'lucide-react-native';
import { colors, fonts, radius, space, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { happyHourNotes, type SlotOffer } from '../../services/offers';

/**
 * Above a slot grid: what the day's happy hours give, said once ("Happy hour 3–10 pm · Rs 101 off
 * your booking"); the slots themselves carry a small mark. Nothing when no slot is covered.
 * Same as the website.
 */
export const HappyHourNote: React.FC<{ slots: { offer?: SlotOffer | null }[]; style?: StyleProp<ViewStyle> }> = ({ slots, style }) => {
  useTheme();
  const notes = happyHourNotes(slots);
  if (!notes.length) return null;
  return (
    <View style={[{ gap: space.sm }, style]}>
      {notes.map((note) => (
        <View key={note} style={styles.note}>
          <TicketPercent size={16} color={colors.accent} />
          <Text style={styles.text}>{note}</Text>
        </View>
      ))}
    </View>
  );
};

const styles = createStyles(() => ({
  note: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm + 2,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.primaryLine, backgroundColor: colors.mint,
  },
  text: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 13.5, color: colors.ink },
}));
