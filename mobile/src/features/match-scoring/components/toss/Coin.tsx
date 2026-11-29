import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { fonts, createStyles, currentScheme } from '../../../../components/ui/theme';
import { useTheme } from '../../../../components/ui/useTheme';
import type { CoinSide } from '../../toss';

// The TurfArena coin (design: mobile/design/coin-toss): lime-rimmed night "heads" with the
// TA mark, lime "tails" with stumps. It hovers while waiting, then flips in 3D (1.6 s):
// rises 250 px growing to 1.25×, spins 5 or 5½ turns, lands and bounces once.

export const COIN_SIZE = 168;
const FLIP_MS = 1600;
const MARK = require('../../../../../assets/ta-mark.png');
const NO_PAD = Platform.OS === 'android' ? { includeFontPadding: false } : null;

/** Total spin for each result: whole turns land heads up, an extra half turn lands tails. */
const SPIN: Record<CoinSide, number> = { heads: 1800, tails: 1980 };

/**
 * Opacity of one face for a spin angle: shown while it faces the viewer. Native
 * backface culling is not reliable on every Android device, so this is the source of truth.
 */
function faceOpacity(angle: Animated.AnimatedInterpolation<number>, front: boolean) {
  const input: number[] = [0];
  const output: number[] = [front ? 1 : 0];
  let shown = front;
  for (let edge = 90; edge < SPIN.tails; edge += 180) {
    input.push(edge, edge + 0.01);
    output.push(shown ? 1 : 0, shown ? 0 : 1);
    shown = !shown;
  }
  input.push(SPIN.tails);
  output.push(shown ? 1 : 0);
  return angle.interpolate({ inputRange: input, outputRange: output, extrapolate: 'clamp' });
}

/** Flight: one 0 → 1 value eased per stage exactly like the design's keyframes (0/45/86/93/100%). */
function runFlight(t: Animated.Value) {
  const stage = (to: number, ms: number, easing: (v: number) => number) =>
    Animated.timing(t, { toValue: to, duration: ms, easing, useNativeDriver: true });
  return Animated.sequence([
    stage(0.45, FLIP_MS * 0.45, Easing.bezier(0.15, 0.7, 0.35, 1)), // up, slowing
    stage(0.86, FLIP_MS * 0.41, Easing.bezier(0.6, 0, 0.85, 0.4)), // down, speeding up
    stage(0.93, FLIP_MS * 0.07, Easing.bezier(0, 0, 0.58, 1)), // bounce
    stage(1, FLIP_MS * 0.07, Easing.bezier(0.42, 0, 1, 1)),
  ]);
}

// The coin is the same metal in both themes: a night face (heads) and a lime face (tails).
const NIGHT = '#06140E';
const LIME = '#C6FF3D';

/** Face shading: [offset, colour] stops, lit from the top left. */
const HEADS_METAL = [['0', '#24543F'], ['0.55', '#0B2A1C'], ['1', NIGHT]] as const;
const TAILS_METAL = [['0', '#EEFFAE'], ['0.45', LIME], ['1', '#92D62A']] as const;

const Face: React.FC<{ side: CoinSide }> = ({ side }) => {
  useTheme();
  const heads = side === 'heads';
  const [rim, ring, ringSoft] = heads
    ? [LIME, NIGHT, 'rgba(198,255,61,0.55)']
    : [NIGHT, LIME, 'rgba(6,20,14,0.5)'];
  const r = COIN_SIZE / 2;
  return (
    <View style={styles.face}>
      <Svg width={COIN_SIZE} height={COIN_SIZE} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={`metal-${side}`} cx="0.35" cy="0.28" r="0.97">
            {(heads ? HEADS_METAL : TAILS_METAL).map(([offset, color]) => <Stop key={offset} offset={offset} stopColor={color} />)}
          </RadialGradient>
        </Defs>
        <Circle cx={r} cy={r} r={r} fill={`url(#metal-${side})`} />
        {/* 6 px rim, then the design's inset rings: 7 px solid and 2 px soft. */}
        <Circle cx={r} cy={r} r={r - 3} stroke={rim} strokeWidth={6} fill="none" />
        <Circle cx={r} cy={r} r={r - 9.5} stroke={ring} strokeWidth={7} fill="none" />
        <Circle cx={r} cy={r} r={r - 14} stroke={ringSoft} strokeWidth={2} fill="none" />
      </Svg>
      {heads ? (
        <Image source={MARK} style={{ width: 96, height: 52 }} resizeMode="contain" accessibilityIgnoresInvertColors />
      ) : (
        <Svg width={62} height={58} viewBox="0 0 64 60">
          {[12, 28, 44].map((x) => <Rect key={x} x={x} y={14} width={8} height={44} rx={2.5} fill={NIGHT} />)}
          <Rect x={10} y={6} width={22} height={5} rx={2.5} fill={NIGHT} />
          <Rect x={32} y={6} width={22} height={5} rx={2.5} fill={NIGHT} />
        </Svg>
      )}
      <Text maxFontSizeMultiplier={1} style={[styles.faceLabel, NO_PAD, { color: heads ? LIME : NIGHT }]}>
        {heads ? 'HEADS' : 'TAILS'}
      </Text>
    </View>
  );
};

/**
 * `landed` null: hovering, heads up. Set it to flip; `onLanded` fires when the coin is
 * down (straight away with reduce motion on). Clear it to pick the coin up again. Keep
 * `onLanded` stable: a new function restarts the flip.
 * `lift` is the flight height (smaller on short screens).
 */
export const Coin: React.FC<{ landed: CoinSide | null; lift: number; reduceMotion: boolean; onLanded: () => void }> = ({
  landed, lift, reduceMotion, onLanded,
}) => {
  useTheme();
  const [t] = useState(() => new Animated.Value(0));
  const [hover] = useState(() => new Animated.Value(0));

  // Idle hover: bob 8 px and tilt 18°, 2.6 s, while waiting for the flip.
  useEffect(() => {
    if (landed || reduceMotion) { hover.setValue(0); return; }
    const ease = Easing.inOut(Easing.ease);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(hover, { toValue: 1, duration: 1300, easing: ease, useNativeDriver: true }),
      Animated.timing(hover, { toValue: 0, duration: 1300, easing: ease, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [landed, reduceMotion, hover]);

  useEffect(() => {
    if (!landed) { t.setValue(0); return; }
    if (reduceMotion) { t.setValue(1); onLanded(); return; }
    t.setValue(0);
    const flight = runFlight(t);
    flight.start(({ finished }) => { if (finished) onLanded(); });
    return () => flight.stop();
  }, [landed, reduceMotion, t, onLanded]);

  const spin = SPIN[landed ?? 'heads'];
  const stops = [0, 0.45, 0.86, 0.93, 1];
  const y = t.interpolate({ inputRange: stops, outputRange: [0, -lift, 0, -16, 0] });
  const scale = t.interpolate({ inputRange: stops, outputRange: [1, 1.25, 1, 1, 1] });
  const angle = t.interpolate({ inputRange: [0, 0.45, 0.86, 1], outputRange: [0, spin / 2, spin, spin] });
  const shadow = {
    opacity: t.interpolate({ inputRange: [0, 0.45, 0.86, 1], outputRange: [0.6, 0.15, 0.6, 0.6] }),
    scale: t.interpolate({ inputRange: [0, 0.45, 0.86, 1], outputRange: [1, 0.4, 1, 1] }),
  };
  const face = (side: CoinSide) => ({
    opacity: faceOpacity(angle, side === 'heads'),
    transform: [
      { perspective: 900 },
      { translateY: y },
      { scale },
      { rotateX: angle.interpolate({ inputRange: [0, 360], outputRange: side === 'heads' ? ['0deg', '360deg'] : ['180deg', '540deg'], extrapolate: 'extend' }) },
    ],
  });

  return (
    <View style={styles.stage}>
      <Animated.View style={[styles.shadow, { opacity: shadow.opacity, transform: [{ scale: shadow.scale }] }]} />
      <Animated.View
        style={{
          transform: [
            { perspective: 900 },
            { translateY: hover.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) },
            { rotateY: hover.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '18deg'] }) },
          ],
        }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={landed ? `Coin landed ${landed}` : 'TurfArena coin'}
      >
        <View style={styles.glow}>
          <Animated.View style={[styles.layer, face('heads')]}><Face side="heads" /></Animated.View>
          <Animated.View style={[styles.layer, face('tails')]}><Face side="tails" /></Animated.View>
        </View>
      </Animated.View>
    </View>
  );
};

const styles = createStyles(() => ({
  stage: { width: COIN_SIZE, height: COIN_SIZE + 32, alignItems: 'center' },
  glow: {
    width: COIN_SIZE, height: COIN_SIZE, borderRadius: COIN_SIZE / 2,
    shadowColor: LIME, shadowOpacity: 0.4, shadowRadius: 17, shadowOffset: { width: 0, height: 0 },
  },
  layer: { ...StyleSheet.absoluteFill, backfaceVisibility: 'hidden' },
  face: { width: COIN_SIZE, height: COIN_SIZE, alignItems: 'center', justifyContent: 'center', gap: 6 },
  faceLabel: { fontFamily: fonts.display, fontSize: 15, letterSpacing: 3.6, paddingLeft: 3.6 },
  shadow: { position: 'absolute', top: COIN_SIZE + 16, width: 128, height: 16, borderRadius: 8, backgroundColor: currentScheme() === 'light' ? 'rgba(6,20,14,0.28)' : 'rgba(0,0,0,0.6)' },
}));
