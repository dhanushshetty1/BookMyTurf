import React, { useMemo, useState } from 'react';
import { FlatList, Platform, Text, View } from 'react-native';
import { FadeIn } from '../../../components/ui';
import { antonLine, colors, DENSE_FONT_SCALE, fonts, radius, SLANT, space, type, createStyles, themed } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { ballChip, liveFeed, type BallLine, type EventLine, type FeedRow, type Match, type MilestoneLine, type OverLine } from '../engine/index.ts';
import { nameOfFor, withTeamNames } from '../teams';
import type { ScoredMatch } from '../types';
import { BallChip } from './BallChip';
import { ChevronRow } from './moments/Chevrons';

// Feed tab: ball-by-ball commentary on a timeline, newest first, in the same language as
// the scoring screen: lime for boundaries and free hits, red for wickets, blaze for the
// hat-trick, deep green for milestones.

const RAIL = 52; // the timeline column: over.ball and the ball chip
const NO_PAD = Platform.OS === 'android' ? { includeFontPadding: false } : null;
type Names = (text: string) => string;

const BALL_TONE = themed<Record<string, { title: string; bg?: string; accent?: string }>>(() => ({
  six: { title: colors.accent, bg: colors.mint, accent: colors.primary },
  four: { title: colors.accent, bg: colors.mint, accent: colors.primaryLine },
  wicket: { title: colors.danger, bg: colors.dangerBg, accent: colors.danger },
  extra: { title: colors.warning },
}));

const EVENT_LABEL: Record<string, string> = {
  info: 'Match', toss: 'Toss', start: 'Play', break: 'Innings break', result: 'Result',
};

/** Slanted FREE HIT / HAT-TRICK tape, as on the splash cards. */
const FlagTape: React.FC<{ flag: string }> = ({ flag }) => {
  useTheme();
  const freeHit = flag === 'FREE HIT';
  const fg = colors.onAccent;
  return (
    <View style={[styles.tape, { backgroundColor: freeHit ? colors.primary : colors.blaze }]}>
      {freeHit ? <ChevronRow count={2} width={6} height={9} gap={1} color={fg} upright /> : null}
      <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={[styles.tapeText, NO_PAD, { color: fg }]}>{flag}</Text>
    </View>
  );
};

/** The left column of the timeline: a chip (or a marker) on the rail. */
const Rail: React.FC<{ label?: string; children: React.ReactNode; first: boolean; last: boolean }> = ({ label, children, first, last }) => {
  useTheme();
  return (
    <View style={styles.rail}>
      <View style={[styles.railLine, first && { top: 18 }, last && { bottom: '50%' }]} />
      {children}
      {label ? <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={styles.railLabel}>{label}</Text> : null}
    </View>
  );
};

const BallItem: React.FC<{ line: BallLine; names: Names }> = ({ line, names }) => {
  useTheme();
  const tone = BALL_TONE[line.tag] ?? { title: line.ball.type === 'R' && !line.ball.runs ? colors.muted : colors.ink };
  return (
    <View style={[styles.body, tone.bg && { backgroundColor: tone.bg, borderLeftColor: tone.accent }, tone.bg ? styles.bodyCard : null]}>
      <View style={styles.titleRow}>
        <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={[styles.title, { color: tone.title }]}>{names(line.title)}</Text>
        {line.flags.map((f) => <FlagTape key={f} flag={f} />)}
      </View>
      {line.detail ? <Text style={type.small}>{names(line.detail)}</Text> : null}
    </View>
  );
};

const MilestoneItem: React.FC<{ line: MilestoneLine; names: Names }> = ({ line, names }) => {
  useTheme();
  return (
    <View style={styles.milestone}>
      <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={[styles.milestoneValue, NO_PAD, antonLine(30, 0.95)]}>{line.value}</Text>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.milestoneTitle} numberOfLines={2}>{names(line.title)}</Text>
        <Text style={[type.small, { color: colors.inkSoft }]}>{names(line.detail)}</Text>
      </View>
    </View>
  );
};

const OverItem: React.FC<{ line: OverLine; names: Names }> = ({ line, names }) => {
  useTheme();
  return (
    <View style={styles.overCard}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.label}>{line.partial ? `Over ${line.overNum} so far` : `End of over ${line.overNum}`}</Text>
        <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={styles.overScore}>{names(line.score)}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={styles.overRuns}>
          {line.runs} run{line.runs === 1 ? '' : 's'}
          {line.wickets ? <Text style={{ color: colors.danger }}> · {line.wickets} wkt{line.wickets === 1 ? '' : 's'}</Text> : null}
        </Text>
        {line.need !== null ? <Text style={[type.small, { color: colors.accent }]}>Need {line.need}</Text> : null}
      </View>
    </View>
  );
};

const EventItem: React.FC<{ line: EventLine; names: Names }> = ({ line, names }) => {
  useTheme();
  const result = line.tag === 'result';
  return (
    <View style={[styles.event, result && styles.result]}>
      <Text style={[type.label, { fontSize: 11 }, result && { color: colors.accent }]}>{EVENT_LABEL[line.tag] ?? 'Match'}</Text>
      <Text style={[styles.eventText, result && styles.resultText]}>{names(line.text)}</Text>
    </View>
  );
};

const Row: React.FC<{ row: FeedRow; names: Names; first: boolean; last: boolean }> = ({ row, names, first, last }) => {
  useTheme();
  const { line } = row;
  return (
    <View>
      {row.header ? (
        <View style={styles.header}>
          <View style={styles.headerRule} />
          <View style={styles.headerTag}><Text style={styles.headerText}>{row.header}</Text></View>
          <View style={styles.headerRule} />
        </View>
      ) : null}
      <View style={styles.item}>
        <Rail label={line.kind === 'ball' || line.kind === 'milestone' ? line.over : undefined} first={first && !row.header} last={last}>
          {line.kind === 'ball' ? <BallChip chip={ballChip(line.ball)} size={30} />
            : line.kind === 'milestone' ? <View style={[styles.marker, { backgroundColor: colors.accent }]} />
              : line.kind === 'over' ? <View style={[styles.marker, styles.overMarker]} />
                : <View style={[styles.marker, line.tag === 'result' && { backgroundColor: colors.accent }]} />}
        </Rail>
        <View style={{ flex: 1 }}>
          {line.kind === 'ball' ? <BallItem line={line} names={names} />
            : line.kind === 'milestone' ? <MilestoneItem line={line} names={names} />
              : line.kind === 'over' ? <OverItem line={line} names={names} />
                : <EventItem line={line} names={names} />}
        </View>
      </View>
    </View>
  );
};

/** Feed tab: ball-by-ball commentary, newest first; balls scored while it is open ease in. */
export const FeedTab: React.FC<{ record: ScoredMatch; match: Match }> = ({ record, match }) => {
  useTheme();
  const rows = useMemo(() => liveFeed(match, nameOfFor(record), { title: record.booking.turfName }), [match, record]);
  const names = (text: string) => withTeamNames(record, text);
  // Rows are keyed by position from the oldest, so only rows added after opening get a new key.
  const [openedWith] = useState(rows.length);
  return (
    <FlatList
      data={rows}
      keyExtractor={(_, i) => String(rows.length - i)}
      renderItem={({ item, index }) => {
        const row = <Row row={item} names={names} first={index === 0} last={index === rows.length - 1} />;
        return rows.length - index > openedWith ? <FadeIn>{row}</FadeIn> : row;
      }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      initialNumToRender={20}
      ListEmptyComponent={<Text style={[type.body, { textAlign: 'center', paddingVertical: space.xxl }]}>Commentary starts with the first ball.</Text>}
    />
  );
};

const styles = createStyles(() => ({
  content: { padding: space.lg, paddingBottom: space.xxl },
  item: { flexDirection: 'row', gap: space.md, alignItems: 'stretch' },

  rail: { width: RAIL, alignItems: 'center', paddingVertical: space.sm, gap: 4 },
  railLine: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: colors.border },
  railLabel: { fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 0.4, color: colors.muted, backgroundColor: colors.bg, paddingHorizontal: 2 },
  marker: { width: 10, height: 10, borderRadius: 5, marginTop: 10, backgroundColor: colors.border, borderWidth: 2, borderColor: colors.bg },
  overMarker: { width: 14, height: 4, borderRadius: 1, borderWidth: 0, marginTop: 22, backgroundColor: colors.muted, transform: [{ skewX: SLANT }] },

  body: { paddingVertical: space.sm + 2, gap: 3 },
  bodyCard: { borderRadius: radius.md, borderLeftWidth: 3, paddingHorizontal: space.md, marginVertical: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  title: { fontFamily: fonts.condensedBlack, fontSize: 16, letterSpacing: 0.6, textTransform: 'uppercase' },

  tape: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 3, transform: [{ skewX: SLANT }] },
  tapeText: { fontFamily: fonts.display, fontSize: 11, letterSpacing: 0.6 },

  milestone: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, marginVertical: 4,
    backgroundColor: colors.deep, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primaryLine, padding: space.md,
  },
  milestoneValue: { fontFamily: fonts.display, color: colors.accent, transform: [{ skewX: SLANT }], minWidth: 44 },
  milestoneTitle: { fontFamily: fonts.condensedBlack, fontSize: 15, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.ink },

  overCard: {
    flexDirection: 'row', alignItems: 'center', marginVertical: space.sm,
    backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    borderLeftWidth: 3, borderLeftColor: colors.muted, padding: space.md,
  },
  overScore: { fontFamily: fonts.display, fontSize: 18, color: colors.ink },
  overRuns: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.inkSoft },

  event: { paddingVertical: space.sm + 2, gap: 2 },
  eventText: { fontFamily: fonts.bodyMedium, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  result: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primaryLine, padding: space.md, marginVertical: 4 },
  resultText: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },

  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginVertical: space.md },
  headerRule: { flex: 1, height: 1, backgroundColor: colors.border },
  headerTag: { backgroundColor: colors.surfaceHigh, paddingHorizontal: space.md, paddingVertical: 4, transform: [{ skewX: SLANT }] },
  headerText: { fontFamily: fonts.condensedBlack, fontSize: 12, letterSpacing: 1.6, textTransform: 'uppercase', color: colors.inkSoft },
}));
