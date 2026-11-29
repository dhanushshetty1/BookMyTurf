import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Polygon, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { fonts, SLANT, createStyles } from '../../../../components/ui/theme';
import { useTheme } from '../../../../components/ui/useTheme';
import type { MomentKind } from '../../moments';
import { ART } from './looks';
import { ChevronRow } from './Chevrons';
import type { Motion } from './motion';

// The artwork behind each card's text, from the designs (mobile/design/match-moments).
// Positions are the designs' pixels on the 358×200 card, times `s`.


type ArtProps = { s: number; motion: Motion };

/** A tall box tilted −12° whose contents wipe in along the slant. */
const TiltedBand: React.FC<ArtProps & { right: number; top: number; width: number; height: number; delaySeconds?: number; children: React.ReactNode }> = ({
  s, motion, right, top, width, height, delaySeconds = 0, children,
}) => {
  useTheme();
  return (
    <View style={{ position: 'absolute', right: right * s, top: top * s, width: width * s, height: height * s, overflow: 'hidden', transform: [{ rotate: SLANT }] }}>
      <Animated.View style={{ flex: 1, transform: [{ translateX: motion.wipe(width * s, delaySeconds) }] }}>{children}</Animated.View>
    </View>
  );
};

/** Vertical bars: the designs' repeating-linear-gradient stripes. */
const Bars: React.FC<{ s: number; width: number; bar: number; gap: number; color: string }> = ({ s, width, bar, gap, color }) => {
  useTheme();
  return (
    <View style={styles.bars}>
      {Array.from({ length: Math.ceil(width / (bar + gap)) }, (_, i) => (
        <View key={i} style={{ width: bar * s, marginRight: gap * s, backgroundColor: color }} />
      ))}
    </View>
  );
};

const StripedBand: React.FC<ArtProps & { right: number; width: number; bar: number; gap: number; color: string }> = ({ right, width, bar, gap, color, ...art }) => {
  useTheme();
  return (
    <TiltedBand {...art} right={right} top={-60} width={width} height={330}>
      <Bars s={art.s} width={width} bar={bar} gap={gap} color={color} />
    </TiltedBand>
  );
};

const SolidStripe: React.FC<ArtProps & { right: number; width?: number; color: string; delaySeconds?: number }> = ({ right, width = 24, color, delaySeconds, ...art }) => {
  useTheme();
  return (
    <TiltedBand {...art} right={right} top={-50} width={width} height={310} delaySeconds={delaySeconds}>
      <View style={{ flex: 1, backgroundColor: color }} />
    </TiltedBand>
  );
};

/** FOUR: a slanted lime frame with an outlined "4". */
const FourFrame: React.FC<ArtProps> = ({ s, motion }) => {
  useTheme();
  const w = 150 * s;
  const h = 164 * s;
  const inner = { w: w - 4, h: h - 4 };
  const size = 120 * s;
  return (
    <View style={{ position: 'absolute', right: -26 * s, top: 18 * s, width: w, height: h, overflow: 'hidden', transform: [{ skewX: SLANT }] }}>
      <Animated.View style={[styles.fourBox, { transform: [{ translateX: motion.wipe(w) }] }]}>
        <Svg width={inner.w} height={inner.h}>
          {/* Centred as in the design (20 px right padding); baseline for Anton at line-height 1. */}
          <SvgText
            x={(inner.w - 20 * s) / 2}
            y={inner.h / 2 + 0.4236 * size}
            textAnchor="middle"
            fontFamily={fonts.display}
            fontSize={size}
            fill="none"
            stroke={ART.fourLine}
            strokeWidth={2}
          >
            4
          </SvgText>
        </Svg>
      </Animated.View>
    </View>
  );
};

/** BOWLED: three stumps, the outer two lean and both bails fly. Drawn on a 120×150 grid. */
const BrokenStumps: React.FC<ArtProps> = ({ s, motion }) => {
  useTheme();
  const u = (112 / 120) * s;
  const bails = motion.bails(u);
  const rect = (x: number, y: number, w: number, h: number, r: number) => ({
    position: 'absolute' as const, left: x * u, top: y * u, width: w * u, height: h * u, borderRadius: r * u, backgroundColor: ART.night,
  });
  const stumpOrigin = { transformOrigin: '50% 100%' };
  return (
    <View style={{ position: 'absolute', right: 14 * s, top: 34 * s, width: 112 * s, height: 140 * s }}>
      <Animated.View style={[rect(26, 30, 10, 112, 3), stumpOrigin, { transform: [{ rotate: motion.stumps.left }] }]} />
      <View style={rect(55, 30, 10, 112, 3)} />
      <Animated.View style={[rect(84, 30, 10, 112, 3), stumpOrigin, { transform: [{ rotate: motion.stumps.right }] }]} />
      <Animated.View style={[rect(30, 20, 30, 7, 3.5), { transform: [{ translateX: bails.left.x }, { translateY: bails.left.y }, { rotate: bails.left.rotate }] }]} />
      <Animated.View style={[rect(60, 20, 30, 7, 3.5), { transform: [{ translateX: bails.right.x }, { translateY: bails.right.y }, { rotate: bails.right.rotate }] }]} />
      <View style={[rect(6, 142, 108, 5, 2.5), { opacity: 0.35 }]} />
    </View>
  );
};

/** HAT-TRICK: a huge ghost "3" behind the text (outlined like FOUR's "4"). */
const GhostThree: React.FC<{ s: number }> = ({ s }) => {
  useTheme();
  const size = 230 * s;
  return (
    <Svg width={170 * s} height={220 * s} style={{ position: 'absolute', right: -6 * s, top: -10 * s, transform: [{ skewX: SLANT }] }}>
      <SvgText
        x={85 * s}
        y={110 * s + 0.4236 * size}
        textAnchor="middle"
        fontFamily={fonts.display}
        fontSize={size}
        fill="none"
        stroke={ART.night}
        strokeOpacity={0.28}
        strokeWidth={3}
      >
        3
      </SvgText>
    </Svg>
  );
};

/** NO BALL: three lime chevrons charging in on the right, brightest in front ("next ball"). */
const ChargingChevrons: React.FC<ArtProps> = ({ s, motion }) => {
  useTheme();
  const legs = [0, 1, 2].map((i) => motion.chevron(i));
  return (
    <ChevronRow
      count={3}
      width={44 * s}
      height={92 * s}
      gap={-14 * s}
      color={ART.chevron}
      opacities={legs.map((leg, i) => (typeof leg.opacity === 'number' ? leg.opacity * CHEVRON_FADE[i] : leg.opacity.interpolate({ inputRange: [0, 1], outputRange: [0, CHEVRON_FADE[i]] })))}
      shifts={legs.map((leg) => leg.x)}
      style={{ position: 'absolute', right: 18 * s, top: 54 * s }}
    />
  );
};
const CHEVRON_FADE = [0.3, 0.6, 1];

/** CENTURY: soft lime-to-turf glow behind the number. */
const CenturyGlow: React.FC<{ s: number }> = ({ s }) => {
  useTheme();
  return (
    <Svg width={300 * s} height={240 * s} style={{ position: 'absolute', left: -40 * s, top: -20 * s }}>
      <Defs>
        <RadialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
          {ART.centuryGlow.map(([color, opacity], i) => (
            <Stop key={i} offset={[0, 0.55, 1][i]} stopColor={color} stopOpacity={opacity} />
          ))}
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#glow)" />
    </Svg>
  );
};

/** 150 / 200 / 250…: a slanted lime band the number sits on. */
const ScoreBand: React.FC<ArtProps> = ({ s, motion }) => {
  useTheme();
  return (
    <View style={{ position: 'absolute', left: -12 * s, top: 38 * s, width: 384 * s, height: 96 * s, overflow: 'hidden' }}>
      <Animated.View style={{ flex: 1, transform: [{ translateX: motion.wipe(384 * s) }] }}>
        <Svg width={384 * s} height={96 * s} viewBox="0 0 384 96">
          <Polygon points="22,0 384,0 362,96 0,96" fill="#C6FF3D" />
        </Svg>
      </Animated.View>
    </View>
  );
};

/** The turf-green card background (CSS 102° gradient). */
export const TurfGradient: React.FC<{ from: string; to: string }> = ({ from, to }) => {
  useTheme();
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        <LinearGradient id="turf" x1="0" y1="0.39" x2="1" y2="0.61">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#turf)" />
    </Svg>
  );
};

/** Everything behind the text of one card. */
export const MomentArt: React.FC<ArtProps & { kind: MomentKind }> = ({ kind, ...art }) => {
  useTheme();
  switch (kind) {
    case 'six':
      return <StripedBand {...art} right={-62} width={220} bar={12} gap={14} color={ART.night} />;
    case 'four':
      return <FourFrame {...art} />;
    case 'wicket':
      return <StripedBand {...art} right={-68} width={180} bar={12} gap={14} color={ART.night} />;
    case 'bowled':
      return <BrokenStumps {...art} />;
    case 'hatTrick':
      return <GhostThree s={art.s} />;
    case 'noBall':
      return <ChargingChevrons {...art} />;
    case 'fifty':
      return <SolidStripe {...art} right={38} color={ART.fifty} />;
    case 'century':
      return (
        <>
          <CenturyGlow s={art.s} />
          <SolidStripe {...art} right={38} color={ART.century[0]} />
          <SolidStripe {...art} right={4} color={ART.century[1]} delaySeconds={0.06} />
        </>
      );
    case 'bigScore':
      return (
        <>
          <ScoreBand {...art} />
          <SolidStripe {...art} right={18} width={10} color={ART.bigScore} />
        </>
      );
    case 'partnership':
      return (
        <>
          <SolidStripe {...art} right={50} color={ART.partnership[0]} />
          <SolidStripe {...art} right={16} color={ART.partnership[1]} delaySeconds={0.06} />
        </>
      );
    default:
      return null;
  }
};

const styles = createStyles(() => ({
  bars: { flex: 1, flexDirection: 'row', overflow: 'hidden' },
  fourBox: { flex: 1, borderWidth: 2, borderColor: ART.fourLine, backgroundColor: ART.fourFill },
}));
