import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Card, Segmented } from '../../../components/ui';
import { colors, fonts, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { matchScorecard, type InningsCard, type Match } from '../engine/index.ts';
import { nameOfFor, teamLabel } from '../teams';
import type { ScoredMatch } from '../types';
import { PartnershipCard } from './PartnershipCard';
import { StatHeader, StatRow } from './StatTable';

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => {
  useTheme();
  return (
    <Card style={{ gap: space.sm }}>
      <Text style={type.label}>{title}</Text>
      {children}
    </Card>
  );
};

const InningsView: React.FC<{ card: InningsCard }> = ({ card }) => {
  useTheme();
  const { extras } = card;
  const extrasDetail = [extras.wides && `wd ${extras.wides}`, extras.noBalls && `nb ${extras.noBalls}`, extras.byes && `b ${extras.byes}`].filter(Boolean).join(', ');
  return (
    <View style={{ gap: space.md }}>
      <Card>
        <StatHeader title="Batter" columns={['R', 'B', '4s', '6s', 'SR']} />
        {card.batting.map((b) => (
          <StatRow
            key={b.pid}
            name={b.name}
            note={b.status}
            highlight={!b.out}
            marker={b.onStrike ? <View style={styles.strike} /> : null}
            values={[b.runs, b.balls, b.fours, b.sixes, b.sr]}
          />
        ))}
        {card.batting.length === 0 ? <Text style={[type.small, { paddingVertical: space.md }]}>No one has batted yet.</Text> : null}
        <View style={styles.line}>
          <Text style={type.small}>Extras{extrasDetail ? ` (${extrasDetail})` : ''}</Text>
          <Text style={styles.lineValue}>{extras.total}</Text>
        </View>
        <View style={[styles.line, { borderBottomWidth: 0 }]}>
          <Text style={styles.total}>Total</Text>
          <Text style={styles.total}>{card.total.text}</Text>
        </View>
        {card.waiting.names.length ? (
          <Text style={[type.small, { marginTop: space.xs }]}>
            <Text style={{ fontFamily: fonts.bodySemi, color: colors.inkSoft }}>{card.waiting.label}: </Text>{card.waiting.names.join(', ')}
          </Text>
        ) : null}
        {card.dropsText ? <Text style={[type.small, { marginTop: space.xs }]}>{card.dropsText}</Text> : null}
      </Card>

      {card.bowling.length ? (
        <Card>
          <StatHeader title="Bowler" columns={['O', 'R', 'W', 'Econ']} />
          {card.bowling.map((b) => <StatRow key={b.pid} name={b.name} values={[b.overs, b.runs, b.wickets, b.economy]} strong={2} highlight />)}
        </Card>
      ) : null}

      {card.fallOfWickets.length ? (
        <Section title="Fall of wickets">
          <View style={styles.fowWrap}>
            {card.fallOfWickets.map((w) => (
              <View key={w.wicket} style={styles.fow}>
                <Text style={styles.fowScore}>{w.score}-{w.wicket}</Text>
                <Text style={type.small} numberOfLines={1}>{w.name} · {w.over}</Text>
              </View>
            ))}
          </View>
        </Section>
      ) : null}

      {card.partnerships.length ? (
        <Section title="Partnerships">
          {card.partnerships.map((p, i) => {
            // The last stand is unbroken while neither of its batters is out.
            const isOut = (pid: string | null) => !!pid && card.batting.some((r) => r.pid === pid && r.out);
            const unbroken = i === card.partnerships.length - 1 && !isOut(p.batter1Pid) && !isOut(p.batter2Pid);
            return <PartnershipCard key={`${p.batter1Pid}-${p.batter2Pid}-${i}`} row={p} wicket={i + 1} unbroken={unbroken} />;
          })}
        </Section>
      ) : null}
    </View>
  );
};

/** Card tab: full batting and bowling card for each innings, with a switch between innings. */
export const ScorecardTab: React.FC<{ record: ScoredMatch; matches: { label: string; match: Match }[] }> = ({ record, matches }) => {
  useTheme();
  const [matchIndex, setMatchIndex] = useState(matches.length - 1);
  const current = matches[Math.min(matchIndex, matches.length - 1)].match;
  const cards = useMemo(() => matchScorecard(current, nameOfFor(record)), [current, record]);
  const [picked, setPicked] = useState<number | null>(null);
  // Default to the innings being played (the latest), unless one was picked.
  const index = picked !== null && picked < cards.length ? picked : cards.length - 1;

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {matches.length > 1 ? (
        <Segmented
          options={matches.map((m, i) => ({ value: String(i), label: m.label }))}
          value={String(Math.min(matchIndex, matches.length - 1))}
          onChange={(v) => { setMatchIndex(Number(v)); setPicked(null); }}
        />
      ) : null}
      {cards.length > 1 ? (
        <Segmented
          options={cards.map((c, i) => ({ value: String(i), label: teamLabel(record, c.battingTeam) }))}
          value={String(index)}
          onChange={(v) => setPicked(Number(v))}
        />
      ) : null}
      <InningsView card={cards[index]} />
    </ScrollView>
  );
};

const styles = createStyles(() => ({
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  strike: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  lineValue: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  total: { fontFamily: fonts.display, fontSize: 18, color: colors.ink, letterSpacing: 0.4 },
  fowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  fow: { minWidth: '30%', flexGrow: 1, backgroundColor: colors.surfaceHigh, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 10 },
  fowScore: { fontFamily: fonts.display, fontSize: 17, color: colors.ink },
}));
