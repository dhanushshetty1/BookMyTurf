import React from 'react';
import { Text, View } from 'react-native';
import { colors, DENSE_FONT_SCALE, fonts, radius, space, type, createStyles, currentScheme } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import type { PartnershipRow } from '../engine/index.ts';

// First batter in lime (its text in the readable accent), second in turf green on the night
// pitch and in ink on paper (two greens side by side would not tell them apart), extras faint.
const first = () => ({ bar: colors.primary, text: colors.accent });
const second = () => (currentScheme() === 'light' ? colors.ink : colors.green);

const ordinal = (n: number) => {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
  return `${n}${suffix}`;
};

const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–');

/**
 * One partnership in the Card tab: first batter on the left, second on the right, the
 * stand's total in the middle, and a bar split by what each contributed (extras between).
 *
 *   1ST WICKET                                  UNBROKEN
 *   Ravi                 52                    Kiran
 *   34 (20)             (31)                 12 (11)
 *   ██████████████████████░░░░████████
 *   65%                 6 extras                23%
 */
export const PartnershipCard: React.FC<{ row: PartnershipRow; wicket: number; unbroken: boolean }> = ({ row, wicket, unbroken }) => {
  useTheme();
  const [a, b] = row.shares ?? [];
  // Extras are whatever the batters' runs don't account for.
  const extras = Math.max(0, row.runs - (a?.runs ?? 0) - (b?.runs ?? 0));
  const split = !!a && row.runs > 0;
  const label = `${ordinal(wicket)} wicket partnership, ${row.runs} runs off ${row.balls} balls${unbroken ? ', unbroken' : ''}.`
    + (a ? ` ${a.name} ${a.runs} off ${a.balls}.` : '') + (b ? ` ${b.name} ${b.runs} off ${b.balls}.` : '') + (extras ? ` ${extras} extras.` : '');

  return (
    <View style={styles.card} accessible accessibilityLabel={label}>
      <View style={styles.top}>
        <Text style={styles.eyebrow}>{ordinal(wicket)} wicket</Text>
        {unbroken ? <Text style={[styles.eyebrow, { color: colors.accent }]}>Unbroken</Text> : null}
      </View>

      <View style={styles.row}>
        <Side name={a?.name ?? row.label} runs={a?.runs} balls={a?.balls} color={first().bar} align="left" />
        <View style={styles.middle}>
          <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={styles.total}>{row.runs}</Text>
          <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={type.small}>({row.balls})</Text>
        </View>
        {b ? <Side name={b.name} runs={b.runs} balls={b.balls} color={second()} align="right" /> : <View style={styles.side} />}
      </View>

      {split ? (
        <>
          <View style={styles.bar}>
            {a.runs > 0 ? <View style={{ flex: a.runs, backgroundColor: first().bar }} /> : null}
            {extras > 0 ? <View style={{ flex: extras, backgroundColor: colors.faint }} /> : null}
            {b && b.runs > 0 ? <View style={{ flex: b.runs, backgroundColor: second() }} /> : null}
          </View>
          <View style={styles.row}>
            <Text style={[styles.share, { color: first().text }]}>{percent(a.runs, row.runs)}</Text>
            <Text style={[type.small, styles.extras]}>{extras ? `${extras} extra${extras === 1 ? '' : 's'}` : ''}</Text>
            <Text style={[styles.share, { color: second(), textAlign: 'right' }]}>{b ? percent(b.runs, row.runs) : ''}</Text>
          </View>
        </>
      ) : null}
    </View>
  );
};

const Side: React.FC<{ name: string; runs?: number; balls?: number; color: string; align: 'left' | 'right' }> = ({ name, runs, balls, color, align }) => {
  useTheme();
  return (
    <View style={[styles.side, { alignItems: align === 'left' ? 'flex-start' : 'flex-end' }]}>
      <View style={[styles.nameRow, align === 'right' && { flexDirection: 'row-reverse' }]}>
        <View style={[styles.swatch, { backgroundColor: color }]} />
        <Text style={styles.name} numberOfLines={1}>{name}</Text>
      </View>
      {runs !== undefined ? (
        <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={styles.score}>
          {runs} <Text style={type.small}>({balls ?? 0})</Text>
        </Text>
      ) : null}
    </View>
  );
};

const styles = createStyles(() => ({
  card: { backgroundColor: colors.surfaceHigh, borderRadius: radius.md, padding: space.md, gap: space.sm },
  top: { flexDirection: 'row', justifyContent: 'space-between' },
  eyebrow: { fontFamily: fonts.condensed, fontSize: 11, letterSpacing: 1.3, textTransform: 'uppercase', color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center' },
  side: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  name: { flexShrink: 1, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  score: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.inkSoft },
  middle: { minWidth: 72, alignItems: 'center', paddingHorizontal: space.sm },
  total: { fontFamily: fonts.display, fontSize: 30, lineHeight: 36, color: colors.ink },
  bar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', gap: 2, backgroundColor: colors.border },
  share: { flex: 1, fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 0.6 },
  extras: { textAlign: 'center', minWidth: 72 },
}));
