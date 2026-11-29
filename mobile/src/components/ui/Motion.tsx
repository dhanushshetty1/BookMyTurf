import React, { useEffect, useState } from 'react';
import { Animated, Easing, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from './theme';
import { useReduceMotion } from './useReduceMotion';
import { useTheme } from './useTheme';

/**
 * Fades and lifts its children in when it mounts, so content that swaps (a keypad for a
 * prompt, one tab for another) eases in instead of snapping. Give it a new `key` to
 * replay. No motion with "reduce motion" on.
 */
export const FadeIn: React.FC<{ children: React.ReactNode; style?: StyleProp<ViewStyle>; distance?: number; duration?: number }> = ({
  children, style, distance = 8, duration = 220,
}) => {
  const reduceMotion = useReduceMotion();
  const [p] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  useEffect(() => {
    if (reduceMotion) { p.setValue(1); return; }
    const anim = Animated.timing(p, { toValue: 1, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [p, reduceMotion, duration]);
  return (
    <Animated.View style={[style, { opacity: p, transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
};

/** A progress track whose fill glides to each new value (0–1) instead of jumping. */
export const ProgressTrack: React.FC<{ progress: number; color: string; trackColor: string; height?: number; style?: StyleProp<ViewStyle>; accessibilityLabel?: string }> = ({
  progress, color, trackColor, height = 4, style, accessibilityLabel,
}) => {
  const reduceMotion = useReduceMotion();
  const target = Math.max(0, Math.min(1, progress));
  const [fill] = useState(() => new Animated.Value(target));
  useEffect(() => {
    if (reduceMotion) { fill.setValue(target); return; }
    const anim = Animated.timing(fill, { toValue: target, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [fill, target, reduceMotion]);
  return (
    <View style={[{ height, borderRadius: height / 2, backgroundColor: trackColor, overflow: 'hidden' }, style]} accessibilityLabel={accessibilityLabel}>
      {/* Full-width fill scaled from the left: a transform, so it runs on the native driver. */}
      <Animated.View style={{ height, backgroundColor: color, transformOrigin: 'left center', transform: [{ scaleX: fill }] }} />
    </View>
  );
};

/**
 * A grey outline of content that is still loading (in place of a spinner): a block in the
 * raised surface colour that breathes softly; still when the phone asks to reduce motion.
 */
export const Skeleton: React.FC<{ width?: DimensionValue; height: number; radius?: number; style?: StyleProp<ViewStyle> }> = ({
  width = '100%', height, radius = 8, style,
}) => {
  useTheme();
  const reduceMotion = useReduceMotion();
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduceMotion) { pulse.setValue(1); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.45, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius, backgroundColor: colors.surfaceHigh, opacity: pulse }, style]}
    />
  );
};
