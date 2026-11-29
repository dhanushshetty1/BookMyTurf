import React from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { RollingText } from '../../../components/ui';
import { colors, DENSE_FONT_SCALE, fonts, space, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';

/** Column titles for a batting or bowling table ("R B 4s 6s SR"). */
export const StatHeader: React.FC<{ title: string; columns: string[]; style?: StyleProp<ViewStyle> }> = ({ title, columns, style }) => {
  useTheme();
  return (
    <View style={[styles.row, styles.header, style]}>
      <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={[styles.headText, styles.name]}>{title}</Text>
      {columns.map((c) => <Text key={c} maxFontSizeMultiplier={DENSE_FONT_SCALE} style={[styles.headText, styles.num]}>{c}</Text>)}
    </View>
  );
};

/**
 * One player line. `strong` is the index of the value to emphasise (runs for a batter,
 * wickets for a bowler). `rolling` rolls the figures as they change (the live crease).
 */
export const StatRow: React.FC<{
  name: string;
  note?: string;
  marker?: React.ReactNode;
  values: (string | number)[];
  strong?: number;
  highlight?: boolean;
  dim?: boolean;
  rolling?: boolean;
}> = ({ name, note, marker, values, strong = 0, highlight, dim, rolling }) => {
  useTheme();
  return (
    <View style={[styles.row, styles.line, dim && { opacity: 0.6 }]}>
      <View style={styles.name}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={[styles.nameText, highlight && { color: colors.ink }]} numberOfLines={1}>{name}</Text>
          {marker}
        </View>
        {note ? <Text style={styles.note} numberOfLines={1}>{note}</Text> : null}
      </View>
      {values.map((v, i) => (rolling ? (
        <RollingText
          key={i}
          value={String(v)}
          lineHeight={ROLL_LINE}
          maxFontSizeMultiplier={DENSE_FONT_SCALE}
          containerStyle={[styles.num, styles.rollCell]}
          style={[styles.numText, i === strong && styles.strong]}
        />
      ) : (
        <Text key={i} maxFontSizeMultiplier={DENSE_FONT_SCALE} numberOfLines={1} style={[styles.num, styles.numText, i === strong && styles.strong]}>{v}</Text>
      )))}
    </View>
  );
};

/** Line box for a rolling figure (Barlow at 14–15 px). */
const ROLL_LINE = 19;

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center' },
  header: { paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  line: { paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  headText: { fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.muted },
  name: { flex: 1, paddingRight: space.sm },
  nameText: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.inkSoft },
  note: { fontFamily: fonts.body, fontSize: 12, color: colors.muted, marginTop: 1 },
  num: { width: 38, textAlign: 'right' },
  rollCell: { justifyContent: 'flex-end' },
  numText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.muted, fontVariant: ['tabular-nums'] },
  strong: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
}));
