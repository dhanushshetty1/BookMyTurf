import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors, DENSE_FONT_SCALE, fonts, radius, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';

/** One even row of run buttons ("+0" … "+6"); tapping one records the ball straight away. */
export const RunChoice: React.FC<{ values: number[]; onPick: (runs: number) => void; prefix?: string; selected?: number | null }> = ({ values, onPick, prefix = '+', selected }) => {
  useTheme();
  return (
    <View style={styles.row}>
      {values.map((n) => {
        const active = selected === n;
        return (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`${n} run${n === 1 ? '' : 's'}`}
            accessibilityState={{ selected: active }}
            onPress={() => onPick(n)}
            style={({ pressed }) => [styles.key, active && styles.active, pressed && { opacity: 0.75, transform: [{ scale: 0.96 }] }]}
          >
            <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={[styles.text, active && { color: colors.onAccent }]}>{prefix}{n}</Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = createStyles(() => ({
  row: { flexDirection: 'row', gap: 6 },
  key: { flex: 1, height: 52, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  active: { backgroundColor: colors.primary, borderColor: colors.primary },
  text: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
}));
