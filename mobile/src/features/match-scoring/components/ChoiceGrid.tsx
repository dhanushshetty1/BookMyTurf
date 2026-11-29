import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors, fonts, radius, space, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import type { ChoiceOption } from '../flow';

export type { ChoiceOption };

/** Two-column grid of large choice buttons (players, dismissal modes); `selected` marks the current one. */
export const ChoiceGrid: React.FC<{ options: ChoiceOption[]; onPick: (id: string) => void; selected?: string | null }> = ({ options, onPick, selected }) => {
  useTheme();
  return (
    <View style={styles.grid}>
      {options.map((p) => {
        const active = p.id === selected;
        return (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={p.meta ? `${p.label}, ${p.meta}` : p.label}
            onPress={() => onPick(p.id)}
            style={({ pressed }) => [styles.player, active && styles.active, pressed && { opacity: 0.8 }]}
          >
            <Text style={[styles.name, active && { color: colors.onAccent }]} numberOfLines={1}>{p.label}</Text>
            {p.meta ? <Text style={[styles.meta, active && { color: colors.onAccent }]} numberOfLines={1}>{p.meta}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = createStyles(() => ({
  // Fixed half-width tiles, so an odd last tile keeps its size instead of stretching.
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.sm },
  player: { width: '48.5%', minHeight: 50, justifyContent: 'center', paddingHorizontal: space.md, paddingVertical: 8, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceHigh },
  active: { backgroundColor: colors.primary, borderColor: colors.primary },
  name: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  meta: { fontFamily: fonts.body, fontSize: 12, color: colors.muted, marginTop: 1 },
}));
