import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronUp, type LucideIcon } from 'lucide-react-native';
import { SlantBg } from '../ui';
import { colors, fonts, glow, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

/** Height of the bar above the safe area, so screens can leave room for it. */
export const BOOKING_BAR_HEIGHT = 86;

/**
 * The bar fixed at the bottom of the venue and booking screens: a small label and a value
 * on the left (tap it for details when `onPressSummary` is given) and the slanted action.
 * Without a `value`, the label is shown as a hint instead (e.g. "Tap a time to add it").
 * `was` is the price before an offer, struck through beside the label (the value turns green).
 */
export const BookingBar: React.FC<{
  label: string;
  value?: string;
  was?: string;
  onPressSummary?: () => void;
  summaryHint?: string;
  action: { title: string; icon: LucideIcon; onPress: () => void; disabled?: boolean; accessibilityLabel?: string };
}> = ({ label, value, was, onPressSummary, summaryHint, action }) => {
  useTheme();
  const insets = useSafeAreaInsets();
  const { title, icon: Icon, onPress, disabled, accessibilityLabel } = action;
  const summary = value === undefined ? <Text style={styles.hint} numberOfLines={2}>{label}</Text> : (
    <>
      {/* The struck price sits on the small line, so the price you pay has its line to itself. */}
      <View style={styles.labelLine}>
        <Text style={[type.label, { flexShrink: 1 }]} numberOfLines={1}>{label}</Text>
        {was ? <Text style={styles.was} numberOfLines={1}>{was}</Text> : null}
      </View>
      <View style={styles.valueLine}>
        <Text style={[styles.value, was ? { color: colors.accent } : null]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{value}</Text>
        {onPressSummary ? <ChevronUp size={18} color={colors.muted} /> : null}
      </View>
    </>
  );
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
      {onPressSummary ? (
        <Pressable onPress={onPressSummary} hitSlop={8} style={styles.summary} accessibilityRole="button" accessibilityLabel={value === undefined ? label : `${label}, ${value}${was ? `, was ${was}` : ''}`} accessibilityHint={summaryHint}>
          {summary}
        </Pressable>
      ) : <View style={styles.summary}>{summary}</View>}
      <Pressable
        onPress={onPress}
        disabled={disabled}
        style={({ pressed }) => [styles.action, !disabled && glow, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        accessibilityState={{ disabled }}
      >
        <SlantBg color={disabled ? colors.surfaceHigh : colors.primary} borderColor={disabled ? colors.border : undefined} />
        <Icon size={18} color={disabled ? colors.muted : colors.onAccent} strokeWidth={2.4} />
        <Text style={[styles.actionText, disabled && { color: colors.muted }]} numberOfLines={1}>{title}</Text>
      </Pressable>
    </View>
  );
};

const styles = createStyles(() => ({
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: colors.chrome, borderTopWidth: 1, borderTopColor: colors.border },
  summary: { flex: 1 },
  hint: { fontFamily: fonts.bodyMedium, fontSize: 14, lineHeight: 19, color: colors.inkSoft },
  valueLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  labelLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  value: { fontFamily: fonts.display, fontSize: 28, color: colors.ink, flexShrink: 1 },
  was: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.muted, textDecorationLine: 'line-through', flexShrink: 0 },
  action: { flex: 1.15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, minHeight: 54 },
  actionText: { fontFamily: fonts.condensedBlack, fontSize: 18, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.onAccent },
}));
