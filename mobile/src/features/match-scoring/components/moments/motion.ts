// Motion for the match-moment cards, copied from the designs' CSS @keyframes
// (mobile/design/match-moments). The designs loop every 2.4 s; in the app a card plays
// once: in, hold, and faded out at 66% of that loop (~1.6 s).
//
// One timeline value runs 0 → 66 (percent of the design loop) and every element
// interpolates from it, so keyframes read exactly like the CSS. Only opacity and
// transforms move, so it all runs on the native driver.
import { Animated, Easing } from 'react-native';

const DESIGN_LOOP_MS = 2400;
/** The card has faded out by this point of the design loop. */
export const END_PERCENT = 66;
export const MOMENT_MS = (DESIGN_LOOP_MS * END_PERCENT) / 100;

/** A delay in the designs (`animation-delay: 0.06s`) as percent of the loop. */
const delay = (seconds: number) => ((seconds * 1000) / DESIGN_LOOP_MS) * 100;

const EASE = {
  wipe: Easing.bezier(0.85, 0, 0.15, 1),
  slam: Easing.bezier(0.2, 0.9, 0.3, 1),
  out: Easing.bezier(0, 0, 0.58, 1), // CSS ease-out
  sub: Easing.bezier(0.2, 0.9, 0.25, 1),
  line: Easing.bezier(0.7, 0, 0.2, 1),
  bail: Easing.bezier(0.2, 0.8, 0.3, 1),
};

type Frames = [percent: number, value: number][];
export type Motion = ReturnType<typeof momentMotion>;

/**
 * Every animated value of a card. `s` scales pixel distances with the card. With reduce
 * motion on, everything sits at its settled frame and the card only fades in and out.
 */
export function momentMotion(t: Animated.Value, s: number, reduceMotion: boolean) {
  const k = (frames: Frames, easing: (v: number) => number = Easing.linear, offset = 0) =>
    reduceMotion
      ? frames[frames.length - 1][1]
      : t.interpolate({
        inputRange: frames.map(([p]) => p + offset),
        outputRange: frames.map(([, v]) => v),
        extrapolate: 'clamp',
        easing,
      });
  /** Rotation keyframes in degrees. */
  const deg = (frames: Frames, easing: (v: number) => number = Easing.linear) =>
    reduceMotion
      ? `${frames[frames.length - 1][1]}deg`
      : t.interpolate({
        inputRange: frames.map(([p]) => p),
        outputRange: frames.map(([, v]) => `${v}deg`),
        extrapolate: 'clamp',
        easing,
      });

  return {
    /** Whole card: hold, then fade out (or, reduced, a plain fade in and out). */
    opacity: reduceMotion
      ? t.interpolate({ inputRange: [0, 6, 58, END_PERCENT], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' })
      : k([[58, 1], [END_PERCENT, 0]]),
    /** Wickets: the card contents shake as the headline lands. */
    shake: k([[9, 0], [10.5, -7 * s], [12, 7 * s], [13.5, -4 * s], [15, 3 * s], [16.5, 0]]),
    /** Stripes and bands slide in along the slant; `width` is the element's own width. */
    wipe: (width: number, delaySeconds = 0) => k([[0, -1.15 * width], [8, 0]], EASE.wipe, delay(delaySeconds)),
    slam: { opacity: k([[4, 0], [9, 1]], EASE.slam), scale: k([[4, 1.15], [9, 1]], EASE.slam) },
    kicker: { opacity: k([[2, 0], [8, 1]], EASE.out), x: k([[2, -12 * s], [8, 0]], EASE.out) },
    sub: { opacity: k([[10, 0], [17, 1]], EASE.sub), x: k([[10, -18 * s], [17, 0]], EASE.sub) },
    tag: { opacity: k([[14, 0], [18, 1]], EASE.slam), scale: k([[14, 1.5], [18, 0.94], [20, 1]], EASE.slam) },
    /** The bottom strip rises from below; `height` is the strip's height. */
    strip: (height: number) => k([[20, height], [27, 0]], EASE.sub),
    /** Hat-trick: the lime bar shoots out after the dots. */
    line: k([[10, 0], [18, 1]], EASE.line),
    /**
     * Hat-trick dots: the two wickets already taken are there at once (as on the pinned
     * strip); the third slams in as the card shakes, with a lime ring bursting off it.
     */
    hatTrick: {
      earned: { opacity: k([[2, 0], [6, 1]], EASE.out), scale: k([[2, 0.6], [6, 1]], EASE.slam) },
      third: { opacity: k([[6, 0], [8, 1]]), scale: k([[6, 2.4], [10, 0.9], [12, 1]], EASE.slam) },
      burst: { opacity: k([[9, 0.9], [22, 0]], EASE.out), scale: k([[9, 0.6], [22, 2.8]], EASE.out) },
    },
    /** No-ball chevrons charge in from the left, 60 ms apart. */
    chevron: (i: number) => ({
      opacity: k([[3, 0], [6, 1]], Easing.linear, delay(i * 0.06)),
      x: k([[3, -30 * s], [8, 0]], EASE.slam, delay(i * 0.06)),
    }),
    /** Bowled: the bails fly (`u` = pixels per unit of the stumps drawing) and the outer stumps lean. */
    bails: (u: number) => ({
      left: { x: k([[9, 0], [22, -26 * u]], EASE.bail), y: k([[9, 0], [22, -34 * u]], EASE.bail), rotate: deg([[9, 0], [22, -140]], EASE.bail) },
      right: { x: k([[9, 0], [22, 30 * u]], EASE.bail), y: k([[9, 0], [22, -40 * u]], EASE.bail), rotate: deg([[9, 0], [22, 160]], EASE.bail) },
    }),
    stumps: {
      left: deg([[9, 0], [13, -24], [16, -18]], EASE.slam),
      right: deg([[9, 0], [13, 16], [16, 11]], EASE.slam),
    },
  };
}

/** Starts a card's timeline and calls `onDone` once it has faded out. Returns a stop function. */
export function playMoment(t: Animated.Value, onDone: () => void) {
  const animation = Animated.timing(t, { toValue: END_PERCENT, duration: MOMENT_MS, easing: Easing.linear, useNativeDriver: true });
  animation.start(({ finished }) => { if (finished) onDone(); });
  return () => animation.stop();
}

/** The pinned strips' live element: 1 s pulse (opacity 1 → 0.3 → 1). */
export function pulseLoop(value: Animated.Value) {
  return Animated.loop(Animated.sequence([
    Animated.timing(value, { toValue: 0.3, duration: 500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    Animated.timing(value, { toValue: 1, duration: 500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
  ]));
}

/** Free-hit chevrons marching: 0 → 1 over 0.9 s, looped; see `marchOpacity`. */
export function marchLoop(value: Animated.Value) {
  return Animated.loop(Animated.timing(value, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }));
}

/** Chevron `i` of `count` lights up in turn as a march loop runs. */
export function marchOpacity(value: Animated.Value, i: number, count: number) {
  const points: [number, number][] = [[0, 0.3]];
  if (i > 0) points.push([i / count, 0.3]);
  points.push([(i + 0.5) / count, 1], [(i + 1) / count, 0.3]);
  if (i < count - 1) points.push([1, 0.3]);
  return value.interpolate({ inputRange: points.map(([p]) => p), outputRange: points.map(([, v]) => v), extrapolate: 'clamp' });
}

/** The pinned strips slide in once, like the cards' wipe (8% of the loop). */
export function wipeIn(value: Animated.Value) {
  return Animated.timing(value, { toValue: 1, duration: (DESIGN_LOOP_MS * 8) / 100, easing: EASE.wipe, useNativeDriver: true });
}
