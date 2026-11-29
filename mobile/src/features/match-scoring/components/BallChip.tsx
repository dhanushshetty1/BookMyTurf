import React from 'react';
import { Text, View } from 'react-native';
import { colors, currentScheme, DENSE_FONT_SCALE, fonts, createStyles, themed } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import type { BallChip as BallChipData, BallChipKind } from '../engine/index.ts';

/** Ball colours in the Floodlight palette: lime for boundaries, red for wickets, amber for extras. */
export const CHIP_STYLE = themed<Record<BallChipKind, { bg: string; fg: string; border?: string }>>(() => ({
  dot: { bg: colors.surfaceHigh, fg: colors.muted, border: colors.border },
  run: { bg: currentScheme() === 'light' ? '#FFFFFF' : colors.surfaceHigh, fg: colors.ink, border: currentScheme() === 'light' ? 'rgba(6,20,14,0.2)' : colors.border },
  four: { bg: colors.mint, fg: colors.accent, border: currentScheme() === 'light' ? '#1B8A4B' : colors.primaryLine },
  six: { bg: colors.primary, fg: colors.onAccent },
  wicket: { bg: colors.dangerFill, fg: colors.onAccent },
  wide: { bg: colors.warningBg, fg: colors.warning },
  noball: { bg: colors.warningBg, fg: colors.warning },
  bye: { bg: colors.warningBg, fg: colors.warning },
  drop: { bg: colors.warningBg, fg: colors.warning },
}));

export const BallChip: React.FC<{ chip: BallChipData; size?: number }> = ({ chip, size = 32 }) => {
  useTheme();
  const look = CHIP_STYLE[chip.kind];
  return (
    <View
      accessibilityLabel={chip.ball.desc}
      style={[styles.chip, { width: size, height: size, borderRadius: size / 2, backgroundColor: look.bg }, look.border ? { borderWidth: 1, borderColor: look.border } : null]}
    >
      <Text style={[styles.label, { color: look.fg, fontSize: size * 0.42 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={DENSE_FONT_SCALE}>
        {chip.label}
      </Text>
    </View>
  );
};

/** A ball still to come in the over. */
export const EmptyBall: React.FC<{ size?: number }> = ({ size = 32 }) => {
  useTheme();
  return (
    <View style={[styles.empty, { width: size, height: size, borderRadius: size / 2 }]} />
  );
};

const styles = createStyles(() => ({
  chip: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  label: { fontFamily: fonts.condensedBlack, letterSpacing: 0.3 },
  empty: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.border },
}));
