import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Segmented } from '../../../components/ui';
import { colors, fonts, radius, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { innings1BattingTeam, inningsOvers, liveOvers, otherTeam, type Match, type OversView } from '../engine/index.ts';
import { teamLabel } from '../teams';
import type { ScoredMatch } from '../types';
import { BallChip, EmptyBall } from './BallChip';
import { OversChart } from './OversChart';

/** Each innings' overs, newest first; the innings in progress comes from the live view (with its open over). */
function inningsList(match: Match): OversView[] {
  const first = innings1BattingTeam(match);
  const list: OversView[] = [];
  [match.inn1, match.inn2].forEach((inn, i) => {
    if (i === 1 && !inn.ballLog.length && !(match.innings === 1 && match.phase === 'play')) return;
    if (match.phase === 'play' && match.innings === i) list.push(liveOvers(match));
    else {
      const view = inningsOvers(inn, i === 0 ? first : otherTeam(first));
      list.push({ ...view, rows: [...view.rows].reverse() });
    }
  });
  return list;
}

/** Overs tab: runs per over, then every over with its balls and the score after it. */
export const OversTab: React.FC<{ record: ScoredMatch; match: Match }> = ({ record, match }) => {
  useTheme();
  const list = useMemo(() => inningsList(match), [match]);
  const [picked, setPicked] = useState<number | null>(null);
  const index = picked !== null && picked < list.length ? picked : list.length - 1;
  const view = list[index];

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {list.length > 1 ? (
        <Segmented options={list.map((v, i) => ({ value: String(i), label: teamLabel(record, v.team) }))} value={String(index)} onChange={(v) => setPicked(Number(v))} />
      ) : null}
      {view && view.rows.length ? (
        <>
          <OversChart runs={view.runsPerOver} rows={view.rows} totalOvers={match.totalOvers} />
          {view.rows.map((row) => (
            <View key={row.number} style={[styles.over, row.big && { borderLeftColor: colors.accent }, row.live && { borderColor: colors.primaryLine }]}>
              <View style={styles.overNo}>
                <Text style={type.label}>Over</Text>
                <Text style={styles.overNoValue}>{row.number}</Text>
              </View>
              <View style={styles.balls}>
                {row.chips.map((chip, i) => <BallChip key={i} chip={chip} size={28} />)}
                {Array.from({ length: row.emptySlots }, (_, i) => <EmptyBall key={`e${i}`} size={28} />)}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.overRuns}>{row.runs}{row.wickets ? <Text style={{ color: colors.danger }}> · {row.wickets}w</Text> : null}</Text>
                <Text style={type.small}>{row.live ? 'In progress' : row.score}</Text>
              </View>
            </View>
          ))}
        </>
      ) : (
        <Text style={[type.body, { textAlign: 'center', paddingVertical: space.xxl }]}>No balls bowled yet.</Text>
      )}
    </ScrollView>
  );
};

const styles = createStyles(() => ({
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  over: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 3, borderLeftColor: colors.border, padding: space.md },
  overNo: { width: 38, alignItems: 'center' },
  overNoValue: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  balls: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  overRuns: { fontFamily: fonts.display, fontSize: 18, color: colors.ink },
}));
