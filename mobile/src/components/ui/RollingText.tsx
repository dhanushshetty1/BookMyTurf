import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, useWindowDimensions, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useReduceMotion } from './useReduceMotion';

/**
 * A score that rolls like an odometer: each character that changes slides out and the new
 * one slides in, upward when the value rises and downward when it falls (Undo). Unchanged
 * characters stay still. Works for any text ("54", "4.3", "8.50", "–"); characters line up
 * from the right, so 9 → 10 rolls the units and slides a new tens digit in.
 *
 * Each character sits in a clip box `lineHeight - trimTop - trimBottom` tall (see
 * `antonRoll` for Anton's trims), so the roll stays tight to the glyphs.
 */
export type RollMetrics = { lineHeight: number; trimTop?: number; trimBottom?: number };

/** Anton at `size`: its full 1.505 em line, trimmed like `antonTrim`. */
export const antonRoll = (size: number): RollMetrics => ({
  lineHeight: Math.round(size * 1.505), trimTop: 0.24 * size, trimBottom: 0.26 * size,
});

// Soft roll: a long ease-out (quint), a short travel with a cross-fade, and a ripple from
// the units leftward (each digit starts a little after the one to its right).
const ROLL_MS = 420;
const ROLL_EASE = Easing.bezier(0.22, 1, 0.36, 1);
const RIPPLE_MS = 40;
const TRAVEL = 0.7; // of the clip height
const NO_PAD = Platform.OS === 'android' ? { includeFontPadding: false } : null;

/** +1 when `next` is a bigger number than `prev`, −1 when smaller, +1 if either is not a number. */
const direction = (prev: string, next: string) => {
  const a = parseFloat(prev);
  const b = parseFloat(next);
  return Number.isFinite(a) && Number.isFinite(b) && b < a ? -1 : 1;
};

export const RollingText: React.FC<RollMetrics & {
  value: string;
  style: StyleProp<TextStyle>;
  /** Cap on the phone's text size setting (the box grows with it up to here). */
  maxFontSizeMultiplier?: number;
  accessibilityLabel?: string;
  containerStyle?: StyleProp<ViewStyle>;
}> = ({ value, style, lineHeight, trimTop = 0, trimBottom = 0, maxFontSizeMultiplier = 1.3, accessibilityLabel, containerStyle }) => {
  const reduceMotion = useReduceMotion();
  const { fontScale } = useWindowDimensions();
  const k = Math.min(fontScale, maxFontSizeMultiplier);
  const metrics = { line: lineHeight * k, top: trimTop * k, height: (lineHeight - trimTop - trimBottom) * k };

  // Roll direction for this change; whether new leading characters should slide in.
  const [seen, setSeen] = useState({ value, dir: 1, grew: false });
  if (seen.value !== value) {
    setSeen({ value, dir: direction(seen.value, value), grew: value.length > seen.value.length });
  }
  const chars = [...value];

  return (
    <View
      style={[styles.row, containerStyle]}
      accessible
      accessibilityLabel={accessibilityLabel ?? value}
    >
      {chars.map((char, i) => (
        <Slot
          // Keyed from the right, so the units stay the units when the number grows.
          key={chars.length - i}
          order={chars.length - 1 - i}
          char={char}
          dir={seen.dir}
          enter={seen.grew}
          still={reduceMotion}
          style={style}
          metrics={metrics}
          maxFontSizeMultiplier={maxFontSizeMultiplier}
        />
      ))}
    </View>
  );
};

const Slot: React.FC<{
  char: string;
  /** Position from the right (0 = units), for the ripple. */
  order: number;
  dir: number;
  /** Slide in when it first appears (a new leading digit), not when the screen opens. */
  enter: boolean;
  still: boolean;
  style: StyleProp<TextStyle>;
  metrics: { line: number; top: number; height: number };
  maxFontSizeMultiplier: number;
}> = ({ char, order, dir, enter, still, style, metrics, maxFontSizeMultiplier }) => {
  const [roll, setRoll] = useState({ char, prev: null as string | null, dir, step: enter ? 1 : 0 });
  if (roll.char !== char) setRoll({ char, prev: roll.char, dir, step: roll.step + 1 });
  const [p] = useState(() => new Animated.Value(enter && !still ? 0 : 1));

  useEffect(() => {
    if (roll.step === 0) return;
    if (still) { p.setValue(1); return; }
    p.setValue(0);
    const anim = Animated.timing(p, { toValue: 1, duration: ROLL_MS, delay: order * RIPPLE_MS, easing: ROLL_EASE, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
    // `order` is fixed per slot (slots are keyed by it), so it never replays a roll.
  }, [roll.step, still, p, order]);

  const travel = metrics.height * TRAVEL * roll.dir;
  const text = [style, NO_PAD, { lineHeight: metrics.line, marginTop: -metrics.top }];
  return (
    <View style={{ height: metrics.height, overflow: 'hidden' }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Animated.Text
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        style={[text, {
          opacity: p.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0, 1, 1] }),
          transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [travel, 0] }) }],
        }]}
      >
        {roll.char}
      </Animated.Text>
      {roll.prev !== null && !still ? (
        <Animated.Text
          maxFontSizeMultiplier={maxFontSizeMultiplier}
          style={[text, styles.leaving, {
            opacity: p.interpolate({ inputRange: [0, 0.45, 1], outputRange: [1, 0, 0] }),
            transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [0, -travel] }) }],
          }]}
        >
          {roll.prev}
        </Animated.Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  leaving: { position: 'absolute', left: 0, top: 0 },
});
