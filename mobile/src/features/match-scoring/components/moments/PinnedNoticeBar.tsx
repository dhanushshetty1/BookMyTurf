import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, DENSE_FONT_SCALE, fonts, SLANT } from '../../../../components/ui/theme';
import { useTheme } from '../../../../components/ui/useTheme';
import type { PinnedNotice } from '../../moments';
import { ChevronRow } from './Chevrons';
import { marchLoop, marchOpacity, pulseLoop, wipeIn } from './motion';

const HEIGHT = 52;
const INK = colors.onAccent; // night text on both solid strips
const NO_PAD = Platform.OS === 'android' ? { includeFontPadding: false } : null;

/**
 * The strip pinned under the score card until the next ball. Both are one solid colour
 * with night text, the same shape as the cards' bottom strips:
 *   FREE HIT        lime, "Only a run out counts", chevrons marching ("next ball")
 *   ON A HAT-TRICK  blaze, two wicket dots and a pulsing third, the bowler's name
 * The hat-trick card picks up the same three dots when the third wicket falls.
 * It wipes in once. Remount it (a new `key`) when the notice changes.
 */
export const PinnedNoticeBar: React.FC<{ notice: PinnedNotice; reduceMotion: boolean; style?: StyleProp<ViewStyle> }> = ({ notice, reduceMotion, style }) => {
  useTheme();
  const [enter] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  const [pulse] = useState(() => new Animated.Value(1));
  const [march] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);
  const measured = width > 0;
  const freeHit = notice.kind === 'freeHit';

  // The wipe needs the strip's width, so it starts once the strip is laid out.
  useEffect(() => {
    if (reduceMotion || !measured) return;
    const wipe = wipeIn(enter);
    const live = freeHit ? marchLoop(march) : pulseLoop(pulse);
    wipe.start();
    live.start();
    return () => { wipe.stop(); live.stop(); };
  }, [reduceMotion, measured, freeHit, enter, pulse, march]);

  const translateX = enter.interpolate({ inputRange: [0, 1], outputRange: [-1.15 * width, 0] });
  const label = freeHit ? 'Free hit. Only a run out counts.' : `${notice.bowler} is on a hat-trick. Next ball.`;

  return (
    <View
      style={[styles.clip, style]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
    >
      <Animated.View
        style={[styles.bar, { backgroundColor: freeHit ? colors.primary : colors.blaze },
          { opacity: measured || reduceMotion ? 1 : 0, transform: [{ translateX }] }]}
      >
        <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} numberOfLines={1} style={[styles.title, NO_PAD]}>
          {freeHit ? 'FREE HIT' : 'ON A HAT-TRICK'}
        </Text>
        <View style={styles.slash} />
        {freeHit ? (
          <>
            <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} numberOfLines={1} style={[styles.detail, { flex: 1 }]}>Only a run out counts</Text>
            <ChevronRow
              count={3}
              width={11}
              height={16}
              gap={2}
              color={INK}
              opacities={reduceMotion ? undefined : [0, 1, 2].map((i) => marchOpacity(march, i, 3))}
            />
          </>
        ) : (
          <>
            <View style={styles.dots}>
              <View style={styles.dot} />
              <View style={styles.dot} />
              <Animated.View
                style={[styles.nextDot, { opacity: pulse, transform: [{ scale: pulse.interpolate({ inputRange: [0.3, 1], outputRange: [1.3, 1] }) }] }]}
              />
            </View>
            <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} numberOfLines={1} style={[styles.detail, { flex: 1, textAlign: 'right' }]}>
              {notice.bowler} · next ball
            </Text>
          </>
        )}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  clip: { height: HEIGHT, borderRadius: 12, overflow: 'hidden' },
  bar: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, paddingHorizontal: 16 },
  title: { fontFamily: fonts.display, fontSize: 24, letterSpacing: 0.5, color: INK, transform: [{ skewX: SLANT }] },
  slash: { width: 4, height: 22, backgroundColor: INK, transform: [{ skewX: SLANT }] },
  detail: { fontFamily: fonts.condensedItalic, fontSize: 16, color: INK },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: INK },
  nextDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderStyle: 'dashed', borderColor: INK },
});

const noticeKey = (n: PinnedNotice) => (n.kind === 'hatTrick' ? `hat-trick:${n.bowler}` : 'free-hit');

/**
 * Where the pinned strip lives under the score card. It opens to make room (instead of
 * pushing the screen down in one jump) and closes again when the next ball is bowled,
 * keeping the last strip on screen while it closes.
 */
export const PinnedNoticeSlot: React.FC<{ notice: PinnedNotice | null; reduceMotion: boolean; gap: number }> = ({ notice, reduceMotion, gap }) => {
  useTheme();
  const [shown, setShown] = useState(notice);
  if (notice && (!shown || noticeKey(notice) !== noticeKey(shown))) setShown(notice);
  if (!notice && shown && reduceMotion) setShown(null); // no closing motion: drop it straight away
  const [open] = useState(() => new Animated.Value(notice ? 1 : 0));
  const showing = notice !== null; // a new notice object comes every render; only open / closed matters

  useEffect(() => {
    const toValue = showing ? 1 : 0;
    if (reduceMotion) { open.setValue(toValue); return; }
    // Height can't use the native driver; it is one short tween while the strip opens or closes.
    const anim = Animated.timing(open, { toValue, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    anim.start(({ finished }) => { if (finished && !showing) setShown(null); });
    return () => anim.stop();
  }, [showing, reduceMotion, open]);

  if (!shown) return null;
  return (
    <Animated.View style={{ height: open.interpolate({ inputRange: [0, 1], outputRange: [0, HEIGHT + gap] }), overflow: 'hidden' }}>
      <PinnedNoticeBar key={noticeKey(shown)} notice={shown} reduceMotion={reduceMotion} style={{ marginTop: gap }} />
    </Animated.View>
  );
};
