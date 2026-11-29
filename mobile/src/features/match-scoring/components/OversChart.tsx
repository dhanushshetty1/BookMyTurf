import React, { useEffect, useState } from 'react';
import { Animated, Easing, ScrollView, Text, View } from 'react-native';
import { Card, useReduceMotion } from '../../../components/ui';
import { colors, DENSE_FONT_SCALE, fonts, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import type { OverRow } from '../engine/index.ts';
import { overTicks, runsAxis } from '../flow';

const BAR_MAX = 96; // tallest bar (the axis top)
const HEAD = 30; // room above a full bar for its value and wicket dots
const AXIS_W = 24;
const MIN_SLOT = 12; // narrower than this (long innings) and the chart scrolls sideways
const BIG_OVER = 10;

/**
 * A bar that grows to its height (native-driven scale from the baseline), with its label
 * (runs, wicket dots) riding on top of it.
 */
const Bar: React.FC<{ fraction: number; width: number; color: string; border?: string; children?: React.ReactNode }> = ({ fraction, width, color, border, children }) => {
  useTheme();
  const reduceMotion = useReduceMotion();
  const target = Math.max(0.03, Math.min(1, fraction));
  const [scale] = useState(() => new Animated.Value(reduceMotion ? target : 0));
  useEffect(() => {
    if (reduceMotion) { scale.setValue(target); return; }
    const anim = Animated.timing(scale, { toValue: target, duration: 420, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [scale, target, reduceMotion]);
  return (
    <View style={{ height: BAR_MAX, justifyContent: 'flex-end', alignItems: 'center' }}>
      <Animated.View
        style={{
          width, height: BAR_MAX, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: color,
          borderWidth: border ? 1.5 : 0, borderColor: border, transformOrigin: 'bottom', transform: [{ scaleY: scale }],
        }}
      />
      {children ? (
        <Animated.View style={[styles.riding, { transform: [{ translateY: scale.interpolate({ inputRange: [0, 1], outputRange: [-3, -BAR_MAX - 3] }) }] }]}>
          {children}
        </Animated.View>
      ) : null}
    </View>
  );
};

/**
 * Runs per over across the whole innings: one slot for every over (bowled or not), so the
 * chart starts at the left and fills up as the innings goes on. Gridlines on a 0 · ½ · top
 * scale, the runs on each bar, red dots for wickets, lime for 10+ run overs, and the over
 * in progress outlined.
 */
export const OversChart: React.FC<{ runs: number[]; rows: OverRow[]; totalOvers: number }> = ({ runs, rows, totalOvers }) => {
  useTheme();
  const [width, setWidth] = useState(0);
  const total = Math.max(1, totalOvers, runs.length);
  const { top, ticks } = runsAxis(Math.max(0, ...runs));
  const byOver = new Map(rows.map((r) => [r.number, r]));
  const plotW = Math.max(0, width - AXIS_W);
  const slot = width ? Math.max(MIN_SLOT, plotW / total) : 0;
  const barW = Math.min(22, Math.max(6, slot * 0.62));
  const showValues = slot >= 16;
  const labelled = new Set(overTicks(total));
  const y = (value: number) => HEAD + BAR_MAX - (value / top) * BAR_MAX; // from the top of the plot

  const wicketsTotal = rows.reduce((sum, r) => sum + r.wickets, 0);
  const summary = `Runs per over, ${runs.length} of ${total} overs: ${runs.map((r, i) => `over ${i + 1}, ${r}`).join('; ')}. ${wicketsTotal} wickets.`;

  const plot = (
    <View style={{ width: slot * total }}>
      <View style={{ height: HEAD + BAR_MAX, flexDirection: 'row', alignItems: 'flex-end' }}>
        {Array.from({ length: total }, (_, i) => {
          const over = i + 1;
          const r = runs[i];
          const row = byOver.get(over);
          if (r === undefined) {
            // Still to be bowled: a faint mark on the baseline shows the innings' length.
            return <View key={over} style={[styles.slot, { width: slot }]}><View style={[styles.future, { width: barW }]} /></View>;
          }
          const live = !!row?.live;
          const big = r >= BIG_OVER;
          return (
            <View key={over} style={[styles.slot, { width: slot }]}>
              <Bar fraction={r / top} width={barW} color={live ? colors.mint : big ? colors.primary : colors.green} border={live ? colors.accent : undefined}>
                {row?.wickets ? (
                  <View style={styles.wickets}>
                    {Array.from({ length: Math.min(3, row.wickets) }, (_, w) => <View key={w} style={styles.wicketDot} />)}
                  </View>
                ) : null}
                {showValues ? (
                  <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={[styles.value, (big || live) && { color: colors.accent }]}>{r}</Text>
                ) : null}
              </Bar>
            </View>
          );
        })}
      </View>
      <View style={styles.baseline} />
      <View style={{ flexDirection: 'row' }}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={{ width: slot, alignItems: 'center' }}>
            {labelled.has(i + 1) ? (
              <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} numberOfLines={1} style={[styles.overLabel, i < runs.length && { color: colors.inkSoft }]}>{i + 1}</Text>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <Card style={{ paddingBottom: space.md }}>
      <View style={styles.head}>
        <Text style={type.label}>Runs per over</Text>
        <View style={styles.legend}>
          <View style={[styles.key, { backgroundColor: colors.primary }]} /><Text style={styles.legendText}>{BIG_OVER}+</Text>
          <View style={styles.wicketDot} /><Text style={styles.legendText}>Wicket</Text>
        </View>
      </View>

      <View style={styles.chart} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessible accessibilityLabel={summary}>
        {width ? (
          <>
            {/* Runs scale and gridlines */}
            <View style={{ width: AXIS_W, height: HEAD + BAR_MAX }}>
              {ticks.map((t) => (
                <Text key={t} maxFontSizeMultiplier={DENSE_FONT_SCALE} style={[styles.tick, { top: y(t) - 7 }]}>{t}</Text>
              ))}
            </View>
            <View style={{ flex: 1 }}>
              {ticks.slice(1).map((t) => <View key={t} style={[styles.grid, { top: y(t) }]} />)}
              {slot * total > plotW + 1 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>{plot}</ScrollView>
              ) : plot}
            </View>
          </>
        ) : null}
      </View>
    </Card>
  );
};

const styles = createStyles(() => ({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  key: { width: 9, height: 9, borderRadius: 2 },
  legendText: { fontFamily: fonts.condensed, fontSize: 11, letterSpacing: 0.8, color: colors.muted, marginRight: 6 },
  chart: { flexDirection: 'row', marginTop: space.md, minHeight: HEAD + BAR_MAX + 18 },
  tick: { position: 'absolute', right: 6, fontFamily: fonts.condensed, fontSize: 10, color: colors.muted },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.hairline },
  slot: { alignItems: 'center', justifyContent: 'flex-end' },
  future: { height: 2, borderRadius: 1, backgroundColor: colors.border },
  riding: { position: 'absolute', bottom: 0, alignItems: 'center', gap: 2 },
  value: { fontFamily: fonts.condensed, fontSize: 11, color: colors.inkSoft },
  wickets: { flexDirection: 'row', gap: 2 },
  wicketDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.danger },
  baseline: { height: 1, backgroundColor: colors.border },
  overLabel: { fontFamily: fonts.condensed, fontSize: 10, color: colors.muted, marginTop: 4 },
}));
