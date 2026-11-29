import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Modal, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, Pattern, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { ArrowLeftRight, X } from 'lucide-react-native';
import { Button, Display, IconButton } from '../../../../components/ui';
import { antonLine, colors, fonts, SLANT, space, type, createStyles, currentScheme } from '../../../../components/ui/theme';
import { useTheme } from '../../../../components/ui/useTheme';
import { otherTeam, type TeamName } from '../../engine/index.ts';
import { haptic } from '../../feedback';
import { useReduceMotion } from '../../../../components/ui/useReduceMotion';
import { flipCoin, tossWinner, type CoinSide } from '../../toss';
import { Coin } from './Coin';

export type TossOutcome = { winner: TeamName; choice: 'Bat' | 'Bowl' };

type Phase = 'call' | 'flipping' | 'result';
const RESULT_MS = 1160; // the result's slam, shake and rise-ins (design timings)
const DECIDED_HOLD_MS = 900; // "X WILL BAT FIRST" stays up before the toss closes
const NO_PAD = Platform.OS === 'android' ? { includeFontPadding: false } : null;
const sideWord = (side: CoinSide) => (side === 'heads' ? 'HEADS' : 'TAILS');

/**
 * Full-screen coin toss before a match (design: mobile/design/coin-toss). One team calls
 * heads or tails, the coin flips, the winner picks bat or bowl and the result goes back
 * to match setup. "Flip again" re-tosses; close (X or back) before bat / bowl is picked
 * leaves setup unchanged.
 * Mount it only while open, so every toss starts fresh.
 */
export const CoinToss: React.FC<{
  teams: Record<TeamName, string>;
  venue: string;
  onClose: () => void;
  onDone: (outcome: TossOutcome) => void;
}> = ({ teams, venue, onClose, onDone }) => {
  useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const [phase, setPhase] = useState<Phase>('call');
  const [caller, setCaller] = useState<TeamName>('Hustlers');
  const [call, setCall] = useState<CoinSide>('heads');
  const [landed, setLanded] = useState<CoinSide | null>(null);
  const [choice, setChoice] = useState<TossOutcome['choice'] | null>(null);
  const [r] = useState(() => new Animated.Value(0)); // result timeline, ms
  const [blink] = useState(() => new Animated.Value(1)); // beam and "in the air" pulse

  const winner = landed ? tossWinner(caller, call, landed) : null;
  const winnerName = winner ? teams[winner] : '';
  const name = (team: TeamName) => teams[team].toUpperCase();

  const flip = () => {
    haptic.tap();
    setChoice(null);
    setLanded(flipCoin());
    setPhase('flipping');
  };
  const again = () => {
    haptic.tap();
    setLanded(null);
    setChoice(null);
    setPhase('call');
  };
  const onLanded = useCallback(() => {
    haptic.boundary();
    setPhase('result');
  }, []);

  // The result plays in once; with reduce motion it simply appears.
  useEffect(() => {
    if (phase !== 'result') { r.setValue(0); return; }
    if (landed && winnerName) AccessibilityInfo.announceForAccessibility(`${landed}. ${winnerName} won the toss.`);
    if (reduceMotion) { r.setValue(RESULT_MS); return; }
    const anim = Animated.timing(r, { toValue: RESULT_MS, duration: RESULT_MS, easing: Easing.linear, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [phase, reduceMotion, r, landed, winnerName]);

  // Floodlight beam and "IN THE AIR…" pulse while the coin is up.
  useEffect(() => {
    if (phase !== 'flipping' || reduceMotion) { blink.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(blink, { toValue: 0.35, duration: 400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(blink, { toValue: 1, duration: 400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [phase, reduceMotion, blink]);

  // Once bat or bowl is picked, show it briefly, then hand the toss back to setup.
  useEffect(() => {
    if (!choice || !winner) return;
    const timer = setTimeout(() => onDone({ winner, choice }), DECIDED_HOLD_MS);
    return () => clearTimeout(timer);
  }, [choice, winner, onDone]);

  const decide = (picked: TossOutcome['choice']) => { haptic.tap(); setChoice(picked); };
  // Closing after bat / bowl was picked keeps that result instead of dropping it.
  const close = () => (choice && winner ? onDone({ winner, choice }) : onClose());

  // Result motion, from the design's keyframes (ms on the result timeline).
  const at = (input: number[], output: number[], easing?: (v: number) => number) =>
    r.interpolate({ inputRange: input, outputRange: output, extrapolate: 'clamp', easing });
  const slamEase = Easing.bezier(0.2, 0.9, 0.3, 1);
  const riseEase = Easing.bezier(0.2, 0.9, 0.25, 1);
  const rise = (i: number) => {
    const from = 320 + i * 120;
    return { opacity: at([from, from + 350], [0, 1], riseEase), transform: [{ translateY: at([from, from + 350], [16, 0], riseEase) }] };
  };
  const bandWidth = 510;

  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={close}>
      <View style={styles.screen}>
        <Backdrop />
        {phase === 'flipping' ? <Animated.View pointerEvents="none" style={[styles.beam, { opacity: blink }]}><Beam /></Animated.View> : null}

        <View style={[styles.header, { paddingTop: insets.top + space.md }]}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={type.eyebrow} numberOfLines={1}>{venue}</Text>
            <Display size={56}>THE TOSS</Display>
            <View style={styles.teams}>
              <Text style={styles.team} numberOfLines={1}>{name('Warriors')}</Text>
              <View style={styles.vs}><Text style={styles.vsText}>VS</Text></View>
              <Text style={styles.team} numberOfLines={1}>{name('Hustlers')}</Text>
            </View>
          </View>
          <IconButton icon={X} label="Close the toss" onPress={close} bg={colors.surfaceHigh} />
        </View>

        <View style={styles.stage}>
          <Pitch />
          {phase === 'result' ? (
            <>
              <View pointerEvents="none" style={[styles.band, { width: bandWidth, marginLeft: -bandWidth / 2 }]}>
                <Animated.View style={{ flex: 1, transform: [{ translateX: at([0, 280], [-1.15 * bandWidth, 0], Easing.bezier(0.85, 0, 0.15, 1)) }] }}>
                  <Svg width={bandWidth} height={96}>
                    <Polygon points={`24,0 ${bandWidth},0 ${bandWidth - 24},96 0,96`} fill={colors.primary} />
                  </Svg>
                </Animated.View>
              </View>
              <Animated.View
                pointerEvents="none"
                style={[styles.burst, { opacity: at([0, 700], [0.9, 0], Easing.out(Easing.ease)), transform: [{ scale: at([0, 700], [0.4, 1.8], Easing.out(Easing.ease)) }] }]}
              />
            </>
          ) : null}
          <View style={{ marginTop: 32 }}>
            <Coin landed={landed} lift={Math.min(250, height * 0.28)} reduceMotion={reduceMotion} onLanded={onLanded} />
          </View>
        </View>

        <View style={[styles.panel, { paddingBottom: insets.bottom + space.lg }]}>
          {phase === 'call' ? (
            <>
              <View style={styles.callRow}>
                <Text style={styles.callLabel} numberOfLines={1}>{name(caller)} CALL</Text>
                <IconButton icon={ArrowLeftRight} label={`Let ${teams[otherTeam(caller)]} call instead`} onPress={() => { haptic.tap(); setCaller(otherTeam(caller)); }} bg={colors.surfaceHigh} size={34} />
              </View>
              <View style={styles.pair}>
                {(['heads', 'tails'] as const).map((side) => (
                  <Button
                    key={side}
                    title={sideWord(side)}
                    variant={call === side ? 'primary' : 'secondary'}
                    onPress={() => { haptic.tap(); setCall(side); }}
                    accessibilityLabel={`${teams[caller]} call ${side}${call === side ? ', selected' : ''}`}
                    style={{ flex: 1 }}
                  />
                ))}
              </View>
              <Button title="Flip the coin" onPress={flip} style={{ marginTop: space.lg }} />
            </>
          ) : phase === 'flipping' ? (
            <View style={styles.center}>
              <Animated.Text maxFontSizeMultiplier={1.2} style={[styles.inAir, { opacity: blink }]}>IN THE AIR…</Animated.Text>
              <Text style={styles.callLabel}>{name(caller)} CALLED {sideWord(call)}</Text>
            </View>
          ) : landed && winner ? (
            <>
              <Animated.View style={[styles.center, { transform: [{ translateX: at([260, 320, 380, 440, 500, 560], [0, -6, 6, -3, 2, 0]) }] }]}>
                <Animated.Text
                  maxFontSizeMultiplier={1}
                  accessibilityRole="header"
                  style={[styles.result, NO_PAD, antonLine(88, 0.9), {
                    opacity: at([120, 296], [0, 1], slamEase),
                    transform: [{ skewX: SLANT }, { scale: at([120, 296, 360, 440], [1.4, 0.94, 1.03, 1], slamEase) }],
                  }]}
                >
                  {sideWord(landed)}!
                </Animated.Text>
                <Animated.Text style={[styles.won, rise(0)]} numberOfLines={1}>{name(winner)} WON THE TOSS</Animated.Text>
              </Animated.View>
              {choice ? (
                <View style={styles.decided}>
                  <Text style={styles.decidedText} numberOfLines={1}>{name(winner)} WILL {choice.toUpperCase()} FIRST</Text>
                </View>
              ) : (
                <Animated.View style={[styles.pair, { marginTop: space.lg }, rise(1)]}>
                  <Button title="Bat first" onPress={() => decide('Bat')} style={{ flex: 1 }} accessibilityLabel={`${teams[winner]} bat first`} />
                  <Button title="Bowl first" variant="secondary" onPress={() => decide('Bowl')} style={{ flex: 1 }} accessibilityLabel={`${teams[winner]} bowl first`} />
                </Animated.View>
              )}
              <Animated.View style={[styles.center, rise(2)]}>
                <Pressable onPress={again} disabled={!!choice} accessibilityRole="button" hitSlop={8} style={styles.againBtn}>
                  <Text style={styles.again}>FLIP AGAIN</Text>
                </Pressable>
              </Animated.View>
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};

/** Night pitch: faint turf stripes along the slant and a deep-green glow behind the coin. */
const Backdrop: React.FC = () => {
  useTheme();
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        <Pattern id="tossStripes" width={88} height={88} patternUnits="userSpaceOnUse" patternTransform="rotate(12)">
          <Rect width={44} height={88} fill="rgba(27,138,75,0.09)" />
        </Pattern>
        <RadialGradient id="tossGlow" cx="50%" cy="50%" rx="70%" ry="38%">
          <Stop offset="0" stopColor={colors.deep} stopOpacity={0.95} />
          <Stop offset="1" stopColor={colors.deep} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#tossStripes)" />
      <Rect width="100%" height="100%" fill="url(#tossGlow)" />
    </Svg>
  );
};

/** Halfway line and centre circle through the coin. */
const Pitch: React.FC = () => {
  useTheme();
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
      <Line x1="0" y1="50%" x2="100%" y2="50%" stroke={colors.green} strokeOpacity={0.45} strokeWidth={2} />
      <Circle cx="50%" cy="50%" r={128} stroke={colors.green} strokeOpacity={0.45} strokeWidth={2} fill="none" />
      <Circle cx="50%" cy="50%" r={5} fill={colors.green} fillOpacity={0.6} />
    </Svg>
  );
};

const Beam: React.FC = () => {
  // Floodlight from above: a faint lime haze on the night pitch, a stronger one on paper.
  const { isDark } = useTheme();
  return (
    <Svg width="100%" height="100%">
      <Defs>
        <RadialGradient id="tossBeam" cx="50%" cy="30%" rx="60%" ry="50%">
          <Stop offset="0" stopColor={colors.primary} stopOpacity={isDark ? 0.16 : 0.4} />
          <Stop offset="0.7" stopColor={colors.primary} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#tossBeam)" />
    </Svg>
  );
};

const styles = createStyles(() => ({
  screen: { flex: 1, backgroundColor: colors.bg },
  beam: { position: 'absolute', left: 0, right: 0, top: 0, height: 520 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.xl },
  teams: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.sm },
  team: { flexShrink: 1, fontFamily: fonts.condensedBlack, fontSize: 20, letterSpacing: 1.2, color: colors.ink },
  vs: { backgroundColor: colors.primary, paddingHorizontal: 8, paddingVertical: 2, transform: [{ skewX: SLANT }] },
  vsText: { fontFamily: fonts.display, fontSize: 16, color: colors.onAccent },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  band: { position: 'absolute', left: '50%', top: '50%', height: 96, marginTop: -48, overflow: 'hidden', transform: [{ rotate: SLANT }] },
  burst: {
    position: 'absolute', top: '50%', left: '50%', width: 240, height: 240, marginTop: -120, marginLeft: -120,
    borderRadius: 120, borderWidth: 3, borderColor: colors.accent,
  },
  panel: { paddingHorizontal: space.xl, minHeight: 250, justifyContent: 'flex-end' },
  callRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.md, marginBottom: space.md },
  callLabel: { fontFamily: fonts.condensedItalic, fontSize: 14, letterSpacing: 3.9, color: colors.inkSoft, textAlign: 'center', flexShrink: 1 },
  pair: { flexDirection: 'row', gap: space.md },
  center: { alignItems: 'center', gap: 10 },
  inAir: { fontFamily: fonts.display, fontSize: 34, letterSpacing: 2.7, color: colors.ink, transform: [{ skewX: SLANT }] },
  result: { fontFamily: fonts.display, color: colors.accent, textShadowColor: currentScheme() === 'light' ? 'transparent' : 'rgba(198,255,61,0.45)', textShadowRadius: 30, textShadowOffset: { width: 0, height: 0 } },
  won: { fontFamily: fonts.condensedBlack, fontSize: 22, letterSpacing: 1.8, color: colors.ink },
  decided: { marginTop: space.lg, height: 54, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink, transform: [{ skewX: SLANT }] },
  decidedText: { fontFamily: fonts.display, fontSize: 22, letterSpacing: 1.3, color: colors.bg, paddingHorizontal: space.md },
  againBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.lg, marginTop: space.sm },
  again: { fontFamily: fonts.condensedItalic, fontSize: 15, letterSpacing: 3.6, color: colors.inkSoft, textDecorationLine: 'underline' },
}));

