import React, { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { antonLine, fonts, radius, SLANT, createStyles } from '../../../../components/ui/theme';
import { useTheme } from '../../../../components/ui/useTheme';
import { momentLabel, type MatchMoment } from '../../moments';
import { ART, CARD_H, CARD_W, LOOKS } from './looks';
import { ChevronRow } from './Chevrons';
import { MomentArt, TurfGradient } from './MomentArt';
import { momentMotion, playMoment, type Motion } from './motion';

const NO_PAD = Platform.OS === 'android' ? { includeFontPadding: false } : null;

/**
 * A match-moment splash laid exactly over the score card (designs:
 * mobile/design/match-moments). It plays once (~1.6 s), then calls `onDone(moment)`;
 * tapping it closes it early. The design's 358×200 card scales down to fit a smaller
 * score card. Give each moment its own `key` so the next one plays from the start, and
 * keep `onDone` stable: a new function restarts the card.
 */
export const MatchMomentCard: React.FC<{ moment: MatchMoment; reduceMotion: boolean; onDone: (moment: MatchMoment) => void }> = ({ moment, reduceMotion, onDone }) => {
  useTheme();
  const look = LOOKS[moment.kind];
  const [t] = useState(() => new Animated.Value(0));
  const [s, setScale] = useState<number | null>(null);
  const motion = useMemo(() => momentMotion(t, s ?? 1, reduceMotion), [t, s, reduceMotion]);
  const measured = s !== null;

  useEffect(() => {
    if (!measured) return;
    return playMoment(t, () => onDone(moment));
  }, [measured, t, onDone, moment]);

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(momentLabel(moment));
  }, [moment]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setScale(Math.min(1, width / CARD_W, height / CARD_H));
  };

  const solidBg = typeof look.bg === 'string' ? look.bg : undefined;
  const px = (n: number) => n * (s ?? 1);

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: solidBg, opacity: motion.opacity }, look.border ? { borderWidth: 1, borderColor: look.border } : null]}
      onLayout={onLayout}
    >
      {typeof look.bg !== 'string' ? <TurfGradient from={look.bg[0]} to={look.bg[1]} /> : null}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => onDone(moment)}
        accessibilityRole="button"
        accessibilityLabel={momentLabel(moment)}
        accessibilityHint="Closes this highlight"
      >
        {measured ? (
          <Animated.View style={[StyleSheet.absoluteFill, look.shake ? { transform: [{ translateX: motion.shake }] } : null]}>
            <MomentArt kind={moment.kind} s={px(1)} motion={motion} />

            <View style={{ position: 'absolute', left: px(22), right: px(16), top: px(18), gap: px(8) }}>
              <Animated.Text
                maxFontSizeMultiplier={1}
                numberOfLines={1}
                style={[styles.kicker, { color: look.kicker, fontSize: px(13), lineHeight: px(15), letterSpacing: px(3.9) },
                  { opacity: motion.kicker.opacity, transform: [{ translateX: motion.kicker.x }] }]}
              >
                {moment.kicker}
              </Animated.Text>

              <Headline moment={moment} px={px} motion={motion} />

              <Animated.Text
                maxFontSizeMultiplier={1}
                numberOfLines={1}
                style={[styles.detail, { color: look.detail, fontSize: px(22), lineHeight: px(24), letterSpacing: px(0.88) },
                  { opacity: motion.sub.opacity, transform: [{ translateX: motion.sub.x }] }]}
              >
                {moment.detail}
              </Animated.Text>
            </View>

            {moment.freeHit ? (
              // The FREE HIT tape: the free-hit chevrons and Anton, slammed on at a slant.
              <Animated.View
                style={[styles.tag, { right: px(14), top: px(14), gap: px(6), paddingVertical: px(6), paddingHorizontal: px(10), backgroundColor: look.tag[0] },
                  { opacity: motion.tag.opacity, transform: [{ skewX: SLANT }, { scale: motion.tag.scale }] }]}
              >
                <ChevronRow count={2} width={px(9)} height={px(13)} gap={px(1)} color={look.tag[1]} upright />
                <Text maxFontSizeMultiplier={1} style={[styles.tagText, NO_PAD, { color: look.tag[1], fontSize: px(17), letterSpacing: px(1.2) }]}>FREE HIT</Text>
              </Animated.View>
            ) : null}

            {moment.strip ? (
              <View style={[styles.stripBox, { height: px(32) }]}>
                <Animated.View
                  style={[styles.strip, { height: px(32), gap: px(10), paddingHorizontal: px(22), backgroundColor: look.strip[0] },
                    { transform: [{ translateY: motion.strip(px(32)) }] }]}
                >
                  {moment.kind === 'noBall' ? null : <View style={{ width: px(14), height: px(4), backgroundColor: look.strip[1], transform: [{ skewX: SLANT }] }} />}
                  <Text maxFontSizeMultiplier={1} numberOfLines={1} style={[styles.stripText, { color: look.strip[1], fontSize: px(14), letterSpacing: px(2.24) }]}>
                    {moment.strip}
                  </Text>
                  {moment.kind === 'noBall' ? (
                    <ChevronRow count={3} width={px(10)} height={px(14)} gap={px(2)} color={look.strip[1]} style={{ marginLeft: 'auto' }} />
                  ) : null}
                </Animated.View>
              </View>
            ) : null}
          </Animated.View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
};

/** The big word or number; milestones put two stacked words beside it, the hat-trick a lime underline. */
const Headline: React.FC<{ moment: MatchMoment; px: (n: number) => number; motion: Motion }> = ({ moment, px, motion }) => {
  useTheme();
  const look = LOOKS[moment.kind];
  const word = (
    <Animated.View style={[styles.slamOrigin, { opacity: motion.slam.opacity, transform: [{ scale: motion.slam.scale }] }]}>
      <Text
        maxFontSizeMultiplier={1}
        numberOfLines={1}
        style={[styles.headline, NO_PAD, antonLine(px(look.headlineSize), 0.86), { color: look.headline, letterSpacing: px(look.headlineSize * 0.01) },
          look.glow ? styles.glow : null]}
      >
        {moment.headline}
      </Text>
    </Animated.View>
  );

  if (moment.beside) {
    const big = moment.kind === 'bigScore';
    return (
      <View style={[styles.row, { gap: px(14) }, big ? { height: px(90), alignItems: 'center' } : { alignItems: 'flex-end' }]}>
        {word}
        <Animated.View style={[!big && { paddingBottom: px(4) }, { opacity: motion.sub.opacity, transform: [{ translateX: motion.sub.x }] }]}>
          {moment.beside.map((w) => (
            <Text key={w} maxFontSizeMultiplier={1} numberOfLines={1} style={[styles.beside, NO_PAD, antonLine(px(30), 0.95), { color: look.beside }]}>{w}</Text>
          ))}
        </Animated.View>
      </View>
    );
  }

  if (moment.kind === 'hatTrick') {
    // The pinned strip's three wicket dots, full size: two already taken, the third
    // slams in with a lime burst, then the lime bar shoots out after them.
    const dot = { width: px(22), height: px(22), borderRadius: px(11), backgroundColor: ART.night };
    const { earned, third, burst } = motion.hatTrick;
    return (
      <View style={{ gap: px(8) }}>
        {word}
        <View style={[styles.row, { alignItems: 'center', gap: px(8), marginLeft: px(4) }]}>
          <Animated.View style={[dot, { opacity: earned.opacity, transform: [{ scale: earned.scale }] }]} />
          <Animated.View style={[dot, { opacity: earned.opacity, transform: [{ scale: earned.scale }] }]} />
          <View>
            <Animated.View style={[styles.burst, { width: px(22), height: px(22), borderRadius: px(11), borderWidth: px(2) },
              { opacity: burst.opacity, transform: [{ scale: burst.scale }] }]} />
            <Animated.View style={[dot, { opacity: third.opacity, transform: [{ scale: third.scale }] }]} />
          </View>
          <Animated.View
            style={[styles.underline, { width: px(150), height: px(8), borderWidth: px(2), marginLeft: px(4) },
              { transform: [{ skewX: SLANT }, { scaleX: motion.line }] }]}
          />
        </View>
      </View>
    );
  }
  return word;
};

const styles = createStyles(() => ({
  root: { borderRadius: radius.lg, overflow: 'hidden' },
  kicker: { fontFamily: fonts.condensedItalic },
  headline: { fontFamily: fonts.display, transform: [{ skewX: SLANT }] },
  slamOrigin: { transformOrigin: 'left center' },
  glow: { textShadowColor: 'rgba(198,255,61,0.45)', textShadowRadius: 26, textShadowOffset: { width: 0, height: 0 } },
  row: { flexDirection: 'row' },
  beside: { fontFamily: fonts.display, transform: [{ skewX: SLANT }] },
  detail: { fontFamily: fonts.condensedBlack },
  tag: { position: 'absolute', flexDirection: 'row', alignItems: 'center' },
  tagText: { fontFamily: fonts.display },
  stripBox: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  strip: { flexDirection: 'row', alignItems: 'center' },
  stripText: { fontFamily: fonts.condensedBlack, flexShrink: 1 },
  underline: { backgroundColor: '#C6FF3D', borderColor: ART.night, transformOrigin: 'left center' },
  burst: { position: 'absolute', borderColor: '#C6FF3D' },
}));
