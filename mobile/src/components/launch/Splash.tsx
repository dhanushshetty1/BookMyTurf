/**
 * "Floodlights & Sport Tiles" splash card.
 *
 * Night-pitch artboard (390×844) scaled to fit the device: floodlight beams and
 * lamps flicker on, a ghost "GAME ON" rises, the TA mark slams in with a screen
 * shake, the wordmark slides along the −12° line, then the tagline, three sport
 * tiles and the segmented loading bar.
 *
 * One 4 s timeline (0 → 1) drives every one-shot keyframe, written as
 * [percent, value] pairs like CSS @keyframes. Only opacity and transforms are
 * animated, so everything runs on the native driver.
 *
 * Fonts (Anton, Barlow Condensed) are loaded by the root layout before this
 * component mounts, and the root layout owns the native launch screen.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Polygon, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { SportIcon, type SportName } from '../ui/SportIcon';
import { createStyles, currentScheme } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

const W = 390; // design width
const H = 844; // design height
const DURATION = 4000; // full timeline (ms): everything settles by ~2.1 s, exit fade at 3.7–4 s
const SEGMENTS = 12;
// Ghost "GAME ON" in the space above the logo, on one line so it always reads whole:
// in Anton the phrase is ~3.3 em, so 100 px is ~330 px, inside the 390 px artboard with
// the slant (the design's two 236 px lines ran off the screen and hid "ON" behind the logo).
const GHOST_SIZE = 100;
const GHOST_BASELINE = 8 + Math.round(GHOST_SIZE * 0.86);
const GHOST_H = GHOST_BASELINE + 16;

// Splash colours per theme: night pitch (design/launch-splash) or paper (its light/ folder).
type Stops = readonly (readonly [string, number])[];
interface SplashColors {
  bg: string; haze: string; logoGlow: Stops; beam: Stops; lamp: string; lampBar: string;
  /** Feathered beams (stacked cones) instead of two flat wedges; lit bulbs get a rim. */
  softBeams: boolean; lampRim: string | null; ghost: string; ghostOpacity: number;
  word: string; wordGlow: string; rule: string; tagline: string; tileBorder: string; tileBg: string; litBorder: string; litBg: string;
  icon: string; iconLit: string; tileLabel: string; warming: string; segTrack: string; segOn: string; blaze: string; night: string;
  logo: number;
}
const DARK: SplashColors = {
  bg: '#06140E', haze: '#12372A', logoGlow: [['#C6FF3D', 0.3], ['#1B8A4B', 0.25], ['#06140E', 0]],
  beam: [['#E8FFB4', 0.38], ['#C6FF3D', 0.1], ['#C6FF3D', 0]], lamp: '#F4F7F2', lampBar: '#1B8A4B', softBeams: false, lampRim: null,
  ghost: '#1B8A4B', ghostOpacity: 0.55, word: '#F4F7F2', wordGlow: 'rgba(198,255,61,0.35)', rule: '#C6FF3D', tagline: '#C6FF3D',
  tileBorder: 'rgba(244,247,242,0.22)', tileBg: 'rgba(18,55,42,0.55)', litBorder: '#C6FF3D', litBg: 'rgba(198,255,61,0.06)',
  icon: '#F4F7F2', iconLit: '#C6FF3D', tileLabel: 'rgba(244,247,242,0.72)', warming: 'rgba(244,247,242,0.75)',
  segTrack: 'rgba(244,247,242,0.14)', segOn: '#C6FF3D', blaze: '#FF5A1F', night: '#06140E',
  logo: require('../../../assets/ta-mark.png'),
};
const LIGHT: SplashColors = {
  // Paper needs a lighter hand than the night pitch: faint beams and ghost text, a soft
  // lime halo, so the logo and wordmark carry the screen.
  bg: '#F4F7F2', haze: '#E3F7C4', logoGlow: [['#C6FF3D', 0.32], ['#C6FF3D', 0.1], ['#F4F7F2', 0]],
  beam: [['#C6FF3D', 0.5], ['#C6FF3D', 0.1], ['#C6FF3D', 0]], lamp: '#FFFFFF', lampBar: '#1B8A4B', softBeams: true, lampRim: '#1B8A4B',
  ghost: '#1B8A4B', ghostOpacity: 0.14, word: '#06140E', wordGlow: 'transparent', rule: '#1B8A4B', tagline: '#0F6B3A',
  tileBorder: 'rgba(6,20,14,0.14)', tileBg: '#FFFFFF', litBorder: '#1B8A4B', litBg: '#EEFFC2',
  icon: '#06140E', iconLit: '#0F6B3A', tileLabel: 'rgba(6,20,14,0.72)', warming: 'rgba(6,20,14,0.7)',
  segTrack: 'rgba(6,20,14,0.10)', segOn: '#1B8A4B', blaze: '#FF5A1F', night: '#06140E',
  logo: require('../../../assets/ta-mark-light.png'),
};
/**
 * A floodlight beam as `layers` nested cones from the lamp (x0, y0) to (x1, y1): each wider
 * and fainter, so they add up to a bright core with soft, feathered edges.
 */
const beamCones = (x0: number, y0: number, x1: number, y1: number, top: number, bottom: number, layers = 5) =>
  Array.from({ length: layers }, (_, i) => {
    const k = (i + 1) / layers;
    const t = top * k;
    const b = bottom * k;
    return `${x0 - t},${y0} ${x0 + t},${y0} ${x1 + b},${y1} ${x1 - b},${y1}`;
  });
const BEAM_CONES = [...beamCones(44, 44, 250, 720, 16, 120), ...beamCones(346, 44, 140, 720, 16, 120)];

const palette = () => (currentScheme() === 'light' ? LIGHT : DARK);

const FONT = {
  anton: 'Anton_400Regular',
  barlowBold: 'BarlowCondensed_700Bold',
  barlowBlackItalic: 'BarlowCondensed_900Black_Italic',
};


const easeOut = Easing.bezier(0.2, 0.9, 0.25, 1);
const slamEase = Easing.bezier(0.2, 0.9, 0.3, 1);

const SPORTS: SportName[] = ['FOOTBALL', 'CRICKET', 'PICKLEBALL'];

type Keyframes = [percent: number, value: number][];

/** Builds every interpolation once from the master timeline value. */
const buildTimeline = (t: Animated.Value) => {
  /** Keyframe helper: points are [percent of timeline, value]. */
  const k = (points: Keyframes, easing: (v: number) => number = Easing.linear) =>
    t.interpolate({
      inputRange: points.map(([p]) => p / 100),
      outputRange: points.map(([, v]) => v),
      extrapolate: 'clamp',
      easing,
    });

  return {
    exit: k([[92, 1], [100, 0]]),

    // Whole stage jolts when the logo lands.
    shakeX: k([[12, 0], [12.7, -4], [13.4, 4], [14.1, -2], [14.8, 0]]),
    shakeY: k([[12, 0], [12.7, 3], [13.4, -2], [14.1, -1], [14.8, 0]]),

    // Floodlights flicker on.
    beams: k([[0, 0], [2, 0.9], [3, 0.1], [4.5, 1], [5.5, 0.3], [8, 1]]),
    lamps: k([[0, 0.15], [2, 1], [3, 0.2], [4.5, 1]]),

    ghostOpacity: k([[0, 0], [12, 1]], easeOut),
    ghostY: k([[0, 160], [12, 0]], easeOut),

    logoOpacity: k([[8, 0], [12, 1]]),
    logoScale: k([[8, 1.45], [12, 0.92], [13.5, 1.05], [14.5, 1], [16.5, 1]], slamEase),
    logoX: k([[12, 0], [13.5, 3], [14.5, -3], [15.5, 2], [16.5, 0]]),

    // Wordmark slides in along the −12° line.
    wordOpacity: k([[15, 0], [22.5, 1]], easeOut),
    wordX: k([[15, -420], [22.5, 0]], easeOut),
    wordY: k([[15, 89], [22.5, 0]], easeOut),

    tagOpacity: k([[19, 0], [26, 1]], easeOut),
    tagX: k([[19, -24], [26, 0]], easeOut),

    // Sport tiles: 120 ms entrance stagger, 300 ms highlight stagger.
    tiles: SPORTS.map((_, i) => {
      const d = i * 3;
      const l = i * 7.5;
      return {
        opacity: k([[19 + d, 0], [24 + d, 1]], slamEase),
        y: k([[19 + d, 24], [24 + d, 0]], slamEase),
        lit: k([[27 + l, 0], [30 + l, 1], [42 + l, 0]]),
      };
    }),

    bottomOpacity: k([[24, 0], [30, 1]]),

    // Segmented bar fills 26% → 52% of the timeline, one segment per step.
    segments: Array.from({ length: SEGMENTS }, (_, i) => {
      const at = 26 + ((i + 1) * 26) / SEGMENTS;
      return k([[at - 0.1, 0], [at, 1]]);
    }),
  };
};

export const Splash: React.FC<{ onFinish?: () => void }> = ({ onFinish }) => {
  useTheme();
  const C = palette();
  const { width, height } = useWindowDimensions();
  const scale = Math.min(width / W, height / H);

  const [t] = useState(() => new Animated.Value(0)); // master timeline 0 → 1
  const [blink] = useState(() => new Animated.Value(1)); // LIVE dot
  const a = useMemo(() => buildTimeline(t), [t]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const blinkLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 0.25, duration: 0, delay: 500, useNativeDriver: true }),
        Animated.timing(blink, { toValue: 1, duration: 0, delay: 500, useNativeDriver: true }),
      ]),
    );

    AccessibilityInfo.isReduceMotionEnabled().then((reduceMotion) => {
      if (cancelled) return;
      if (reduceMotion) {
        // Show the settled frame without motion, then continue.
        t.setValue(0.6);
        timer = setTimeout(() => { if (!cancelled) onFinish?.(); }, 1500);
        return;
      }
      blinkLoop.start();
      Animated.timing(t, { toValue: 1, duration: DURATION, easing: Easing.linear, useNativeDriver: true })
        .start(({ finished }) => { if (finished && !cancelled) onFinish?.(); });
    });

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      blinkLoop.stop();
      t.stopAnimation();
    };
  }, [t, blink, onFinish]);

  return (
    <Animated.View style={[styles.root, { opacity: a.exit }]} accessibilityRole="progressbar" accessibilityLabel="TurfArena is loading">
      <View style={{ width: W, height: H, transform: [{ scale }] }}>
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: a.shakeX }, { translateY: a.shakeY }] }]}>

          {/* Base glow + logo halo */}
          <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${W} ${H}`} pointerEvents="none">
            <Defs>
              <RadialGradient id="bg" cx="50%" cy="42%" rx="60%" ry="30%">
                <Stop offset="0" stopColor={C.haze} stopOpacity={1} />
                <Stop offset="1" stopColor={C.haze} stopOpacity={0} />
              </RadialGradient>
              <RadialGradient id="logoGlow" cx="50%" cy="50%" r="50%">
                {C.logoGlow.map(([color, opacity], i) => <Stop key={i} offset={[0, 0.5, 1][i]} stopColor={color} stopOpacity={opacity} />)}
              </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width={W} height={H} fill="url(#bg)" />
            <Circle cx={195} cy={325} r={120} fill="url(#logoGlow)" />
          </Svg>

          {/* Floodlight beams */}
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: a.beams }]} pointerEvents="none">
            <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${W} ${H}`}>
              <Defs>
                <LinearGradient id="beam" x1="0" y1="0" x2="0" y2="1">
                  {C.beam.map(([color, opacity], i) => <Stop key={i} offset={[0, 0.55, 1][i]} stopColor={color} stopOpacity={opacity} />)}
                </LinearGradient>
              </Defs>
              {C.softBeams ? (
                BEAM_CONES.map((points) => <Polygon key={points} points={points} fill="url(#beam)" fillOpacity={0.22} />)
              ) : (
                <>
                  <Polygon points="30,40 58,40 330,700 150,700" fill="url(#beam)" />
                  <Polygon points="360,40 332,40 60,700 240,700" fill="url(#beam)" />
                </>
              )}
            </Svg>
          </Animated.View>

          {/* Lamp clusters */}
          {[14, 316].map((x) => (
            <Animated.View key={x} pointerEvents="none" style={[styles.lamp, { left: x, opacity: a.lamps }]}>
              <Svg width={60} height={40} viewBox="0 0 60 40">
                {C.lampRim ? <Rect x={1} y={1} width={58} height={29} rx={14} fill="#C6FF3D" fillOpacity={0.22} /> : null}
                {[8, 22, 36, 50].flatMap((cx) =>
                  [8, 22].map((cy) => (
                    <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={C.lampRim ? 4.5 : 5} fill={C.lamp} stroke={C.lampRim ?? undefined} strokeWidth={C.lampRim ? 1.5 : 0} />
                  )),
                )}
                <Rect x={2} y={32} width={56} height={3} fill={C.lampBar} />
              </Svg>
            </Animated.View>
          ))}

          {/* Ghost "GAME ON" */}
          <Animated.View
            pointerEvents="none"
            style={[styles.ghost, { opacity: a.ghostOpacity, transform: [{ translateY: a.ghostY }, { skewX: '-12deg' }] }]}
          >
                        <Svg width={W} height={GHOST_H}>
              <SvgText
                x={W / 2}
                y={GHOST_BASELINE}
                textAnchor="middle"
                fontFamily={FONT.anton}
                fontSize={GHOST_SIZE}
                fill="none"
                stroke={C.ghost}
                strokeOpacity={C.ghostOpacity}
                strokeWidth={1.5}
              >
                GAME ON
              </SvgText>
            </Svg>
          </Animated.View>

          {/* Logo slam */}
          <Animated.View
            style={[styles.logo, { opacity: a.logoOpacity, transform: [{ translateX: a.logoX }, { scale: a.logoScale }] }]}
          >
            <Image source={C.logo} style={styles.logoImage} resizeMode="contain" accessibilityLabel="TurfArena logo" />
          </Animated.View>

          {/* Wordmark */}
          <Animated.View
            style={[styles.centerColumn, { top: 414, opacity: a.wordOpacity, transform: [{ translateX: a.wordX }, { translateY: a.wordY }] }]}
          >
            <Text style={styles.wordmark}>TURF ARENA</Text>
            <View style={styles.limeRule} />
          </Animated.View>

          {/* Tagline */}
          <Animated.View style={[styles.centerRow, { top: 506, opacity: a.tagOpacity, transform: [{ translateX: a.tagX }] }]}>
            <Text style={styles.tagline}>BOOK. PLAY. DOMINATE.</Text>
          </Animated.View>

          {/* Sport tiles */}
          <View style={[styles.centerRow, { top: 566, gap: 16 }]}>
            {SPORTS.map((name, i) => {
              const tile = a.tiles[i];
              return (
                <Animated.View key={name} style={[styles.tileWrap, { opacity: tile.opacity, transform: [{ translateY: tile.y }] }]}>
                  <View style={styles.tile}>
                    <Animated.View style={[StyleSheet.absoluteFill, styles.tileLit, { opacity: tile.lit }]} />
                    {/* Counter-skew so the icon stays upright inside the slanted tile. */}
                    <View style={{ transform: [{ skewX: '12deg' }] }}>
                      <SportIcon name={name} color={C.icon} />
                      <Animated.View style={[StyleSheet.absoluteFill, { opacity: tile.lit }]}>
                        <SportIcon name={name} color={C.iconLit} />
                      </Animated.View>
                    </View>
                  </View>
                  <Text style={styles.tileLabel}>{name}</Text>
                </Animated.View>
              );
            })}
          </View>

          {/* Bottom: label, LIVE tag, segmented progress */}
          <Animated.View style={[styles.bottom, { opacity: a.bottomOpacity }]}>
            <View style={styles.bottomHead}>
              <Text style={styles.warming}>WARMING UP</Text>
              <View style={styles.live}>
                <Animated.View style={[styles.liveDot, { opacity: blink }]} />
                <Text style={styles.liveText}>LIVE</Text>
              </View>
            </View>
            <View style={styles.bar}>
              {a.segments.map((on, i) => (
                <View key={i} style={styles.segTrack}>
                  <Animated.View style={[StyleSheet.absoluteFill, styles.segOn, { opacity: on }]} />
                </View>
              ))}
            </View>
          </Animated.View>

        </Animated.View>
      </View>
    </Animated.View>
  );
};

const styles = createStyles(() => {
  const C = palette();
  return {
  root: { ...StyleSheet.absoluteFill, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  lamp: { position: 'absolute', top: 22 },
  ghost: { position: 'absolute', left: 0, top: 112 },
  logo: { position: 'absolute', left: 65, top: 250, width: 260, height: 142 },
  logoImage: { width: 260, height: 142 },
  centerRow: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  centerColumn: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 10 },
  wordmark: {
    fontFamily: FONT.anton,
    fontSize: 64,
    // No lineHeight: Anton's natural box (1.5em) must not be squeezed or iOS clips
    // the glyph tops. These margins trim it back to the design's 64px line.
    marginTop: -0.24 * 64,
    marginBottom: -0.26 * 64,
    letterSpacing: 1.3,
    color: C.word,
    transform: [{ skewX: '-12deg' }],
    textShadowColor: C.wordGlow,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 28,
  },
  limeRule: { width: 210, height: 4, backgroundColor: C.rule, transform: [{ skewX: '-12deg' }] },
  tagline: { fontFamily: FONT.barlowBlackItalic, fontSize: 18, letterSpacing: 5.8, color: C.tagline },
  tileWrap: { alignItems: 'center', gap: 10 },
  tile: {
    width: 84,
    height: 84,
    borderWidth: 1.5,
    borderColor: C.tileBorder,
    backgroundColor: C.tileBg,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ skewX: '-12deg' }],
  },
  tileLit: {
    borderWidth: 1.5,
    borderColor: C.litBorder,
    backgroundColor: C.litBg,
    shadowColor: '#C6FF3D',
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
  },
  tileLabel: { fontFamily: FONT.barlowBold, fontSize: 12, letterSpacing: 2.9, color: C.tileLabel },
  bottom: { position: 'absolute', left: 32, right: 32, bottom: 64, gap: 12 },
  bottomHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  warming: { fontFamily: FONT.barlowBold, fontSize: 13, letterSpacing: 3.9, color: C.warming },
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingLeft: 8,
    paddingRight: 10,
    backgroundColor: C.blaze,
    transform: [{ skewX: '-12deg' }],
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.night },
  liveText: { fontFamily: FONT.barlowBlackItalic, fontSize: 14, letterSpacing: 1.7, color: C.night },
  bar: { flexDirection: 'row', gap: 5, height: 14, transform: [{ skewX: '-12deg' }] },
  segTrack: { flex: 1, backgroundColor: C.segTrack },
  segOn: { backgroundColor: C.segOn },
  } as const;
});
