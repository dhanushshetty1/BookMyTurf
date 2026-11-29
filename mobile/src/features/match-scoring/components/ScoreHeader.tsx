import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { antonRoll, ProgressTrack, RollingText } from '../../../components/ui';
import { colors, currentScheme, DENSE_FONT_SCALE, fonts, radius, SLANT, space, type, createStyles, themed } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import type { Match, ScoreView } from '../engine/index.ts';
import { isFinished, teamLabel } from '../teams';
import type { ScoredMatch } from '../types';

// Clip boxes for the rolling numbers: the big score trimmed tight to the glyphs; the
// smaller figures keep their full line so the card's layout is unchanged.
const SCORE_ROLL = antonRoll(58);
const ASIDE_ROLL = { lineHeight: Math.round(28 * 1.505), trimTop: 2, trimBottom: 2 };
const CELL_ROLL = { lineHeight: Math.round(18 * 1.505) };

/**
 * The scoreboard's colours. Dark: a card on the night pitch. Light: a floodlit turf-green
 * board (white figures, lime runs) so the score is the one strong block on the paper page.
 */
const BOARD = themed(() => (currentScheme() === 'light'
  ? {
    gradient: ['#18884B', '#0B5530'] as const, edge: 'transparent', stripes: 'rgba(198,255,61,0.07)',
    eyebrow: '#C6FF3D', runs: '#C6FF3D', ink: '#FFFFFF', label: 'rgba(255,255,255,0.72)', track: 'rgba(255,255,255,0.18)', bar: '#C6FF3D', rule: 'rgba(255,255,255,0.16)',
  }
  : {
    gradient: null, edge: colors.border, stripes: null,
    eyebrow: colors.accent, runs: colors.accent, ink: colors.ink, label: colors.muted, track: colors.border, bar: colors.accent, rule: colors.border,
  }));

const inningsLabel = (match: Match, view: ScoreView) => {
  const innings = match.superOverMode ? 'Super over' : view.inningsNumber === 1 ? '1st innings' : '2nd innings';
  return isFinished(match) ? `${innings} · Final` : innings;
};

/**
 * Batting side, the big score, overs progress and the run-rate strip. Free hit and
 * hat-trick ball are shown by the pinned strip under it (PinnedNoticeBar).
 */
export const ScoreHeader: React.FC<{ record: ScoredMatch; match: Match; view: ScoreView }> = ({ record, match, view }) => {
  useTheme();
  const { hero } = view;
  // Chase figures ("Need 0 off 2 balls") mean nothing once the match is over.
  const finished = isFinished(match);
  return (
    <View style={styles.card}>
      {BOARD.gradient ? (
        <>
          <LinearGradient colors={BOARD.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <View style={[styles.stripe, { right: 70, backgroundColor: BOARD.stripes ?? undefined }]} />
          <View style={[styles.stripe, { right: 36, width: 12, backgroundColor: BOARD.stripes ?? undefined }]} />
        </>
      ) : null}
      <View style={styles.topRow}>
        <Text style={[type.eyebrow, { flex: 1, color: BOARD.eyebrow }]} numberOfLines={1}>
          {teamLabel(record, view.battingTeam)} · {inningsLabel(match, view)}
        </Text>
      </View>

      <View style={styles.scoreRow}>
        <View style={{ flex: 1 }}>
          {/* Runs and wickets roll like an odometer as each ball is scored (and back on Undo). */}
          <View style={styles.scoreLine} accessible accessibilityLabel={`${hero.runs} for ${hero.wickets}`}>
            <RollingText value={String(hero.runs)} style={styles.score} {...SCORE_ROLL} maxFontSizeMultiplier={DENSE_FONT_SCALE} />
            <RollingText value="/" style={[styles.score, styles.wickets]} {...SCORE_ROLL} maxFontSizeMultiplier={DENSE_FONT_SCALE} />
            <RollingText value={String(hero.wickets)} style={[styles.score, styles.wickets]} {...SCORE_ROLL} maxFontSizeMultiplier={DENSE_FONT_SCALE} />
          </View>
          <RollingText value={hero.oversText} style={styles.label} lineHeight={17} containerStyle={{ marginTop: 6 }} />
        </View>
        {!finished ? (
          <View style={styles.aside}>
            <Text style={styles.label}>{hero.aside.label}</Text>
            <RollingText value={hero.aside.value} style={styles.asideValue} {...ASIDE_ROLL} maxFontSizeMultiplier={DENSE_FONT_SCALE} />
            {hero.aside.sub ? <Text style={[type.small, { color: BOARD.label }]}>{hero.aside.sub}</Text> : null}
          </View>
        ) : null}
      </View>

      <ProgressTrack
        progress={hero.progress}
        color={BOARD.bar}
        trackColor={BOARD.track}
        style={{ marginTop: space.md }}
        accessibilityLabel={`${Math.round(hero.progress * 100)}% of the innings bowled`}
      />

      <View style={styles.strip}>
        {hero.strip.filter(([label]) => !finished || label !== 'RRR').map(([label, value], i) => (
          <React.Fragment key={label}>
            {i > 0 ? <View style={styles.divider} /> : null}
            <View style={styles.cell}>
              <RollingText value={value} style={styles.cellValue} {...CELL_ROLL} maxFontSizeMultiplier={DENSE_FONT_SCALE} />
              <Text style={[styles.label, { fontSize: 11 }]}>{label}</Text>
            </View>
          </React.Fragment>
        ))}
      </View>
    </View>
  );
};

const styles = createStyles(() => ({
  card: {
    backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: BOARD.edge, padding: space.lg, paddingBottom: space.md, overflow: 'hidden',
    ...(BOARD.gradient ? { shadowColor: '#0B5530', shadowOpacity: 0.28, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 6 } : null),
  },
  stripe: { position: 'absolute', top: -40, bottom: -40, width: 26, transform: [{ skewX: SLANT }] },
  label: { ...type.label, color: BOARD.label },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  scoreRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: space.sm },
  scoreLine: { flexDirection: 'row', alignItems: 'flex-end' },
  score: { fontFamily: fonts.display, fontSize: 58, color: BOARD.runs, letterSpacing: 0.5 },
  wickets: { color: BOARD.ink },
  aside: { alignItems: 'flex-end', paddingBottom: 2 },
  asideValue: { fontFamily: fonts.display, fontSize: 28, color: BOARD.ink },
  strip: { flexDirection: 'row', marginTop: space.md },
  cell: { flex: 1, alignItems: 'center', gap: 1 },
  cellValue: { fontFamily: fonts.display, fontSize: 18, color: BOARD.ink },
  divider: { width: 1, backgroundColor: BOARD.rule },
}));
