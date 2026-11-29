import React from 'react';
import { Animated, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { SLANT } from '../../../../components/ui/theme';

/**
 * A thick forward chevron (">"), the free-hit sign: "next ball". Shared by the no-ball
 * card, its strip, the FREE HIT tag and the pinned free-hit strip so they read as one.
 */
export const Chevron: React.FC<{ width: number; height: number; color: string }> = ({ width: w, height: h, color }) => (
  <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
    <Polygon points={`0,0 ${0.45 * w},0 ${w},${h / 2} ${0.45 * w},${h} 0,${h} ${0.55 * w},${h / 2}`} fill={color} />
  </Svg>
);

/**
 * A row of chevrons on the −12° slant (`upright` when the parent is already slanted);
 * `opacities` and `shifts` may be animated (march, charge-in).
 */
export const ChevronRow: React.FC<{
  count: number;
  width: number;
  height: number;
  gap: number;
  color: string;
  opacities?: (Animated.AnimatedInterpolation<number> | number)[];
  shifts?: (Animated.AnimatedInterpolation<number> | number)[];
  upright?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ count, width, height, gap, color, opacities, shifts, upright, style }) => (
  <View style={[{ flexDirection: 'row', gap }, !upright && { transform: [{ skewX: SLANT }] }, style]}>
    {Array.from({ length: count }, (_, i) => (
      <Animated.View key={i} style={{ opacity: opacities?.[i] ?? 1, transform: [{ translateX: shifts?.[i] ?? 0 }] }}>
        <Chevron width={width} height={height} color={color} />
      </Animated.View>
    ))}
  </View>
);
