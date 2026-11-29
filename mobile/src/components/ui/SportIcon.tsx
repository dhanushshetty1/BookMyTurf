import React from 'react';
import Svg, { Circle, Ellipse, Line, Path, Polygon } from 'react-native-svg';

export type SportName = 'FOOTBALL' | 'CRICKET' | 'TENNIS' | 'PICKLEBALL' | 'BADMINTON';

/** Line-art sport icons (32×32 artboard), shared by the splash card and the Home screen. */
export function SportIcon({ name, color, size = 34, strokeWidth = 1.8 }: { name: SportName; color: string; size?: number; strokeWidth?: number }) {
  const p = { fill: 'none', stroke: color, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      {name === 'FOOTBALL' && (
        <>
          <Circle cx={16} cy={16} r={12} {...p} />
          <Polygon points="16,10.5 21.2,14.3 19.2,20.4 12.8,20.4 10.8,14.3" {...p} />
          <Line x1={16} y1={10.5} x2={16} y2={4} {...p} />
          <Line x1={21.2} y1={14.3} x2={27.4} y2={12.3} {...p} />
          <Line x1={19.2} y1={20.4} x2={23} y2={25.7} {...p} />
          <Line x1={12.8} y1={20.4} x2={9} y2={25.7} {...p} />
          <Line x1={10.8} y1={14.3} x2={4.6} y2={12.3} {...p} />
        </>
      )}
      {name === 'CRICKET' && (
        <>
          <Path d="M22 4 L27 9 L13 23 L8 18 Z" {...p} />
          <Line x1={8} y1={18} x2={4} y2={28} {...p} />
          <Line x1={13} y1={23} x2={4} y2={28} {...p} />
          <Circle cx={24} cy={24} r={3.5} {...p} />
        </>
      )}
      {name === 'TENNIS' && (
        <>
          <Circle cx={16} cy={16} r={12} {...p} />
          <Path d="M6.5 8.5 C11.5 12.5 11.5 19.5 6.5 23.5" {...p} />
          <Path d="M25.5 8.5 C20.5 12.5 20.5 19.5 25.5 23.5" {...p} />
        </>
      )}
      {name === 'PICKLEBALL' && (
        <>
          <Ellipse cx={13} cy={12} rx={8} ry={9} transform="rotate(-30 13 12)" {...p} />
          <Line x1={18} y1={19} x2={26} y2={28} {...p} />
          <Circle cx={25} cy={7} r={3.5} {...p} />
        </>
      )}
      {name === 'BADMINTON' && (
        <>
          {/* Shuttlecock: feather skirt with a band and quills, on a round cork. */}
          <Path d="M12 22 L6.5 6.5 Q16 2.5 25.5 6.5 L20 22 Z" {...p} />
          <Path d="M9 13.5 Q16 11.5 23 13.5" {...p} />
          <Line x1={16} y1={22} x2={16} y2={4.5} {...p} />
          <Line x1={14} y1={22} x2={11} y2={5.5} {...p} />
          <Line x1={18} y1={22} x2={21} y2={5.5} {...p} />
          <Path d="M12 22 Q12 28.5 16 28.5 Q20 28.5 20 22" {...p} />
        </>
      )}
    </Svg>
  );
}
