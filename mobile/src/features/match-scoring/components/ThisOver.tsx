import React, { useEffect, useRef, useState } from 'react';
import { Animated, ScrollView, Text, View } from 'react-native';
import { antonRoll, RollingText, useReduceMotion } from '../../../components/ui';
import { colors, DENSE_FONT_SCALE, fonts, space, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import type { ScoreView } from '../engine/index.ts';
import { BallChip, EmptyBall } from './BallChip';

const CHIP = 32;
const OVER_ROLL = antonRoll(20);

/** A ball just bowled pops into its slot (a small overshoot, then settles). */
const PopIn: React.FC<{ pop: boolean; children: React.ReactNode }> = ({ pop, children }) => {
  useTheme();
  const reduceMotion = useReduceMotion();
  const animate = pop && !reduceMotion;
  const [p] = useState(() => new Animated.Value(animate ? 0 : 1));
  useEffect(() => {
    if (!animate) return;
    const anim = Animated.spring(p, { toValue: 1, friction: 6, tension: 160, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [animate, p]);
  return (
    <Animated.View style={{ opacity: p.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
      {children}
    </Animated.View>
  );
};

/** The over in progress, right above the pad, so every tap shows up where the scorer is looking. */
export const ThisOver: React.FC<{ view: ScoreView; overNumber: number }> = ({ view, overNumber }) => {
  useTheme();
  const balls = view.thisOver.balls;
  // Balls from `popFrom` on were added since the last change and pop in; the over already
  // on screen when it opens does not.
  const [seen, setSeen] = useState({ count: balls.length, popFrom: balls.length });
  if (seen.count !== balls.length) setSeen({ count: balls.length, popFrom: Math.min(seen.count, balls.length) });
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  return (
    <View style={styles.row}>
      <View style={styles.label}>
        <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={styles.labelTop}>Over</Text>
        <RollingText value={String(overNumber)} style={styles.labelValue} {...OVER_ROLL} maxFontSizeMultiplier={DENSE_FONT_SCALE} containerStyle={{ marginTop: 2 }} />
      </View>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.balls}
        // Extras can make an over longer than the row: keep the latest ball in view.
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
      >
        {balls.map((chip, i) => (
          <PopIn key={i} pop={i >= seen.popFrom}><BallChip chip={chip} size={CHIP} /></PopIn>
        ))}
        {Array.from({ length: view.thisOver.emptySlots }, (_, i) => <EmptyBall key={`e${i}`} size={CHIP} />)}
      </ScrollView>
    </View>
  );
};

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  label: { width: 40, alignItems: 'center', borderRightWidth: 1, borderRightColor: colors.border, paddingRight: space.sm },
  labelTop: { fontFamily: fonts.condensed, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.muted },
  labelValue: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  balls: { gap: 6, alignItems: 'center', paddingRight: space.sm },
}));
