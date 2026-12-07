import React from 'react';
import { Text, View } from 'react-native';
import { Coffee, Flag, Handshake, Trophy, Undo2, type LucideIcon } from 'lucide-react-native';
import { Button, Display, Slash } from '../../../components/ui';
import { colors, radius, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { fmtOvers, innings1BattingTeam, otherTeam, plural, resultHeadline, SUPER_OVER_MAX_BALLS, type Match } from '../engine/index.ts';
import { canPlaySuperOver, scoreLine, teamLabel, withTeamNames } from '../teams';
import type { ScoredMatch } from '../types';

const Frame: React.FC<{ icon: LucideIcon; tone?: 'primary' | 'muted'; eyebrow: string; title: string; body: string; children?: React.ReactNode }> = ({ icon: Icon, tone = 'primary', eyebrow, title, body, children }) => {
  useTheme();
  return (
    <View style={styles.card}>
      <View style={[styles.icon, tone === 'muted' && { backgroundColor: colors.surfaceHigh, borderColor: colors.border }]}>
        <Icon size={22} color={tone === 'muted' ? colors.inkSoft : colors.accent} />
      </View>
      <Text style={type.eyebrow}>{eyebrow}</Text>
      <Display size={32} numberOfLines={2} style={{ marginTop: 4, marginLeft: 3 }}>{title}</Display>
      <Slash style={{ marginTop: 8, marginLeft: 4 }} />
      <Text style={[type.body, { marginTop: space.md }]}>{body}</Text>
      {React.Children.toArray(children).some(Boolean) ? <View style={{ gap: space.md, marginTop: space.xl }}>{children}</View> : null}
    </View>
  );
};

/** Between innings: the target, then start the chase. Without `onStart` (watching), just the target. */
export const InningsBreakPanel: React.FC<{ record: ScoredMatch; match: Match; onStart?: () => void; onUndo?: () => void; canUndo?: boolean }> = ({ record, match, onStart, onUndo, canUndo }) => {
  useTheme();
  const first = innings1BattingTeam(match);
  const chasing = teamLabel(record, otherTeam(first));
  const target = match.inn1.runs + 1;
  const balls = match.superOverMode ? SUPER_OVER_MAX_BALLS : match.totalOvers * 6;
  return (
    <Frame
      icon={Coffee}
      eyebrow={match.superOverMode ? 'Super over · break' : 'Innings break'}
      title={`${chasing} need ${target}`}
      body={`${teamLabel(record, first)} made ${match.inn1.runs}/${match.inn1.wickets} in ${fmtOvers(match.inn1.balls)} overs. ${chasing} need ${plural(target, 'run')} from ${plural(balls, 'ball')} to win.`}
    >
      {onStart ? <Button title="Start the chase" onPress={onStart} /> : null}
      {canUndo && onUndo ? <Button title="Undo last ball" icon={Undo2} variant="ghost" onPress={onUndo} /> : null}
    </Frame>
  );
};

/**
 * Match over: the result, then a super over (on a tie), the scorecard or back to bookings.
 * Actions left out are not offered (someone watching only gets the scorecard).
 */
export const ResultPanel: React.FC<{
  record: ScoredMatch;
  onSuperOver?: () => void;
  onScorecard: () => void;
  onDone?: () => void;
  onUndo?: () => void;
  canUndo?: boolean;
}> = ({ record, onSuperOver, onScorecard, onDone, onUndo, canUndo }) => {
  useTheme();
  const result = record.match.result;
  const headline = resultHeadline(result);
  const title = headline.kind === 'win' ? `${withTeamNames(record, headline.title)} won` : headline.title;
  const rawSub = headline.kind === 'win' ? headline.sub.replace(/^won /, '') : headline.sub;
  // "Match tied · match tied" would repeat itself.
  const sub = rawSub.toLowerCase() === title.toLowerCase() ? '' : rawSub;
  const superOver = !!onSuperOver && canPlaySuperOver(record);
  return (
    <Frame
      icon={headline.kind === 'win' ? Trophy : headline.kind === 'tie' ? Handshake : Flag}
      tone={headline.kind === 'abandoned' ? 'muted' : 'primary'}
      eyebrow={headline.kind === 'abandoned' ? 'Match ended' : 'Result'}
      title={title}
      body={[sub && sub.charAt(0).toUpperCase() + sub.slice(1), scoreLine(record)].filter(Boolean).join('. ')}
    >
      {superOver ? <Button title="Play a super over" onPress={onSuperOver} /> : null}
      <Button title="Full scorecard" variant={superOver ? 'secondary' : 'primary'} onPress={onScorecard} />
      {onDone ? <Button title="Back to my bookings" variant="secondary" onPress={onDone} /> : null}
      {canUndo && onUndo ? <Button title="Undo last ball" icon={Undo2} variant="ghost" onPress={onUndo} /> : null}
    </Frame>
  );
};

const styles = createStyles(() => ({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.primaryLine, padding: space.xl },
  icon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.mint, borderWidth: 1, borderColor: colors.primaryLine, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg },
}));
