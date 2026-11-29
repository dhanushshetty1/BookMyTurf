import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronRight, RotateCcw } from 'lucide-react-native';
import { colors, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { formatTime } from '../../utils/format';
import type { BookAgain } from '../../utils/bookings';

/** "Book again": the player's usual venue, court and time, one tap from Home. */
export const BookAgainCard: React.FC<{ target: BookAgain; onPress: () => void; onPressIn?: () => void }> = ({ target, onPress, onPressIn }) => {
  useTheme();
  const time = formatTime(target.time);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      style={({ pressed }) => [styles.card, pressed && { backgroundColor: colors.surfaceHigh }]}
      accessibilityRole="button"
      accessibilityLabel={`Book again: ${target.turfName}, ${target.courtName}, ${time}`}
      accessibilityHint="Opens the court with your usual time picked on its next open day"
    >
      <View style={styles.icon}><RotateCcw size={18} color={colors.accent} /></View>
      <View style={{ flex: 1 }}>
        <Text style={type.eyebrow}>Book again</Text>
        <Text style={type.h3} numberOfLines={1}>{target.turfName} · {target.courtName}</Text>
        <Text style={type.small} numberOfLines={1}>Your usual {time}</Text>
      </View>
      <ChevronRight size={20} color={colors.muted} />
    </Pressable>
  );
};

const styles = createStyles(() => ({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
}));
