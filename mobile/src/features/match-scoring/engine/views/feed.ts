// Feed tab: ball-by-ball commentary with over summaries, milestones and match events.
import { innings1BattingTeam } from '../engine.ts';
import { formatDismissal } from '../dismissal.ts';
import { fmtOvers, isAbandoned, otherTeam, plural } from '../format.ts';
import { ballTeamRuns, isWicketBall } from '../innings.ts';
import { describeMilestone } from '../milestones.ts';
import type { Ball, Innings, Match, NameFn, PlayerId, TeamName } from '../types.ts';
import { getOversFromBallLog } from './overs.ts';

export type FeedTag =
  | 'info' | 'toss' | 'start' | 'break' | 'result' | 'over'
  | 'wicket' | 'extra' | 'six' | 'four' | 'ball' | 'milestone' | 'partnership';

interface LineBase {
  /** The full sentence. */
  text: string;
  tag: FeedTag | string;
  /** "4.5", or "Inn 2 4.5" in innings 2. */
  overBall: string;
  innings: 1 | 2 | null;
}

/** Match events: toss, start, innings break, result. */
export interface EventLine extends LineBase { kind: 'event' }

export interface BallLine extends LineBase {
  kind: 'ball';
  /** "4.5", or "4.5+" for a wide / no-ball. */
  over: string;
  ball: Ball;
  /** "SIX" · "FOUR" · "2 runs" · "Dot ball" · "Wide +1" · "No ball +4" · "2 byes" · "WICKET" */
  title: string;
  /** The bowler; for a wicket the batter and how ("Puneeth · c Kiran b Xavier"). */
  detail: string;
  /** ["FREE HIT", "HAT-TRICK"] */
  flags: string[];
}

export interface MilestoneLine extends LineBase {
  kind: 'milestone';
  over: string;
  value: number;
  /** "FIFTY · Puneeth" / "50-run partnership" */
  title: string;
  detail: string;
}

export interface OverLine extends LineBase {
  kind: 'over';
  overNum: number;
  runs: number;
  wickets: number;
  /** "Warriors 155/1" */
  score: string;
  /** Runs still needed in a chase. */
  need: number | null;
  team: TeamName;
  /** The over in progress. */
  partial?: boolean;
}

export type FeedLine = EventLine | BallLine | MilestoneLine | OverLine;

export interface FeedOptions {
  /** First line's name, "Analycket — 5 overs per side. Warriors vs Hustlers." */
  title?: string;
}

/** Opening pair and first bowler of an innings, from the innings record. */
function inningsOpeners(inn: Innings, nameOf: NameFn) {
  const batters = (inn?.batting || []).slice(0, 2)
    .map(b => (b?.pid ? nameOf(b.pid) : null))
    .filter(Boolean)
    .join(' and ');
  const bowlerPid = (inn?.ballLog || []).find(b => b.bowlerPid)?.bowlerPid || inn?.bowling?.[0]?.pid;
  return { batters, bowler: (bowlerPid && nameOf(bowlerPid)) || '' };
}

/** "Suresh and Manoj at the crease, Vinay to bowl". */
function openersPhrase({ batters, bowler }: { batters: string; bowler: string }): string {
  const crease = batters ? `${batters} at the crease` : '';
  const bowl = bowler ? `${bowler} to bowl` : '';
  return [crease, bowl].filter(Boolean).join(', ');
}

/** All feed lines in match order (oldest first). Use feedRows() to show newest first. */
export function buildMatchCommentary(match: Match, nameOf: NameFn, { title = 'Analycket' }: FeedOptions = {}): FeedLine[] {
  if (!match) return [];
  const lines: FeedLine[] = [];
  const push = (text: string, { tag = '', overBall = '', innings = null }: { tag?: string; overBall?: string; innings?: 1 | 2 | null } = {}) => {
    lines.push({ text, tag, overBall, innings, kind: 'event' });
  };

  const oversLabel = match.totalOvers ? `${match.totalOvers} overs per side` : 'limited overs';
  push(`${title} — ${oversLabel}. Warriors vs Hustlers.`, { tag: 'info' });

  if (match.tossWinner) {
    const choice = match.tossChoice === 'Bat' ? 'bat' : 'bowl';
    const other = otherTeam(match.tossWinner);
    push(`${match.tossWinner} won the toss and elected to ${choice} first.`, { tag: 'toss' });
    push(match.tossChoice === 'Bat' ? `${other} will bowl first.` : `${other} will bat first.`, { tag: 'toss' });
  }

  if (match.superOverMode) push(`Super Over ${match.sequence || 1} — ${match.battingFirst} bat first.`, { tag: 'info' });

  const inn1Bat = innings1BattingTeam(match);

  if (match.inn1?.batting?.length || match.inn1?.ballLog?.length) {
    const openers = openersPhrase(inningsOpeners(match.inn1, nameOf));
    push(`Play begins! ${inn1Bat} batting.${openers ? ` ${openers}.` : ''}`, { tag: 'start' });
  }

  appendInningsCommentary(lines, match.inn1, { inningsNum: 1, battingTeam: inn1Bat, nameOf, match });

  if (match.inn2?.ballLog?.length) {
    const inn2Bat = otherTeam(inn1Bat);
    const target = (match.inn1?.runs || 0) + 1;
    push(`Innings break. Target for ${inn2Bat}: ${target} from ${match.totalOvers} overs.`, { tag: 'break' });
    push(`2nd innings — ${inn2Bat} need ${target} to win.`, { tag: 'start' });
    const openers2 = openersPhrase(inningsOpeners(match.inn2, nameOf));
    if (openers2) push(`${inn2Bat} openers: ${openers2}.`, { tag: 'start' });
    appendInningsCommentary(lines, match.inn2, { inningsNum: 2, battingTeam: inn2Bat, nameOf, match, chaseTarget: target });
  }

  if (match.result) {
    const { winner, margin } = match.result;
    if (isAbandoned(match.result)) push('Match abandoned — no result.', { tag: 'result' });
    else if (winner === 'Tie') push(`Match tied — ${margin}.`, { tag: 'result' });
    else push(`Match over! ${winner} win by ${margin}.`, { tag: 'result' });
  } else if (match.phase === 'innings_break') {
    const target = (match.inn1?.runs || 0) + 1;
    push(`End of innings 1. ${inn1Bat} ${match.inn1.runs}/${match.inn1.wickets} (${fmtOvers(match.inn1.balls)} ov). Target: ${target}.`, { tag: 'break' });
  }

  return lines;
}

function formatOverBall(overNum: number, legalInOver: number, isExtra: boolean): string {
  if (isExtra) return `${overNum}.${Math.max(1, legalInOver + 1)}+`;
  return `${overNum}.${legalInOver}`;
}

/** Bowler of each ball, guessed for old logs without bowlerPid. */
function inferBowlersForBallLog(inn: Innings): (PlayerId | null)[] {
  const ballLog = inn?.ballLog || [];
  const bowling = (inn?.bowling || []).map(b => ({ pid: b.pid, total: b.balls || 0 }));
  const bowled = new Map<PlayerId, number>();
  let currentBowler: PlayerId | null = null;
  let legalInOver = 0;
  let lastOverBowler: PlayerId | null = null;
  const result: (PlayerId | null)[] = [];

  const pickNextBowler = (): PlayerId | null => {
    let eligible = bowling.filter(b => (bowled.get(b.pid) || 0) < b.total);
    if (lastOverBowler) {
      const notLast = eligible.filter(b => b.pid !== lastOverBowler);
      if (notLast.length) eligible = notLast;
    }
    if (!eligible.length) return lastOverBowler || bowling[0]?.pid || null;
    eligible.sort((a, b) => (bowled.get(a.pid) || 0) - (bowled.get(b.pid) || 0));
    return eligible[0].pid;
  };

  for (const ball of ballLog) {
    if (ball.bowlerPid) currentBowler = ball.bowlerPid;
    else if (legalInOver === 0) currentBowler = pickNextBowler();
    result.push(currentBowler);
    if (ball.legal) {
      if (currentBowler) bowled.set(currentBowler, (bowled.get(currentBowler) || 0) + 1);
      legalInOver += 1;
      if (legalInOver === 6) {
        lastOverBowler = currentBowler;
        legalInOver = 0;
        currentBowler = null;
      }
    }
  }
  return result;
}

function appendInningsCommentary(
  lines: FeedLine[], inn: Innings,
  { inningsNum, battingTeam, nameOf, match, chaseTarget }: {
    inningsNum: 1 | 2; battingTeam: TeamName; nameOf: NameFn; match: Match; chaseTarget?: number;
  },
): void {
  if (!inn?.ballLog?.length) return;

  let legalInOver = 0;
  let overNum = 0;
  let runsInOver = 0;
  let wktsInOver = 0;
  // Running score — over summaries show the score at that point.
  let teamRuns = 0;
  let teamWickets = 0;
  const innLabel = inningsNum === 2 ? 'Inn 2' : '';
  const bowlersAtBall = inferBowlersForBallLog(inn);

  for (let i = 0; i < inn.ballLog.length; i++) {
    const ball = inn.ballLog[i];
    const bowlerPid = ball.bowlerPid || bowlersAtBall[i];
    const bowler = bowlerPid ? nameOf(bowlerPid) : 'Bowler';
    const isExtra = !ball.legal && (ball.type === 'WD' || ball.type === 'NB');
    const overBall = isExtra
      ? formatOverBall(overNum, legalInOver, true)
      : (ball.legal ? formatOverBall(overNum, legalInOver + 1, false) : formatOverBall(overNum, legalInOver, true));

    const ballLabel = innLabel ? `${innLabel} ${overBall}` : overBall;
    lines.push({
      text: describeBall(ball, bowler, nameOf), tag: ballTag(ball), overBall: ballLabel, innings: inningsNum,
      kind: 'ball', over: overBall, ball, ...ballSummary(ball, bowler, nameOf),
    });
    for (const ms of ball.milestones || []) {
      lines.push({ ...describeMilestone(ms, nameOf), overBall: ballLabel, innings: inningsNum, kind: 'milestone', over: overBall });
    }
    teamRuns += ballTeamRuns(ball);
    if (isWicketBall(ball)) teamWickets += 1;

    if (ball.legal) {
      legalInOver += 1;
      if (ball.type !== 'W') runsInOver += ball.runs || 0;
      else wktsInOver += 1;
    } else if (ball.type === 'WD' || ball.type === 'NB') {
      runsInOver += 1 + (ball.runs || 0);
      if (isWicketBall(ball)) wktsInOver += 1;
    } else if (isWicketBall(ball)) {
      wktsInOver += 1; // retired / timed out — a wicket, not a ball
    }

    if (ball.legal && legalInOver === 6) {
      const completedOver = overNum + 1;
      const need = chaseTarget && inningsNum === 2 ? Math.max(0, chaseTarget - teamRuns) : null;
      lines.push({
        text: `End of over ${completedOver}: ${runsInOver} run${runsInOver !== 1 ? 's' : ''}${wktsInOver ? `, ${wktsInOver} wicket${wktsInOver !== 1 ? 's' : ''}` : ''}. ${teamRuns}/${teamWickets} (${fmtOvers(completedOver * 6)} ov)${need != null ? ` — need ${need} more` : ''}.`,
        tag: 'over',
        overBall: innLabel ? `${innLabel} ${overNum}.6` : `${overNum}.6`,
        innings: inningsNum,
        kind: 'over',
        overNum: completedOver,
        runs: runsInOver,
        wickets: wktsInOver,
        score: `${battingTeam} ${teamRuns}/${teamWickets}`,
        need,
        team: battingTeam,
      });
      overNum += 1;
      legalInOver = 0;
      runsInOver = 0;
      wktsInOver = 0;
    }
  }

  const finished = match.phase === 'innings_break' || match.phase === 'done' || match.phase === 'review';
  const partialOvers = getOversFromBallLog(inn.ballLog).filter(o => o.partial);
  if (partialOvers.length && !finished) {
    const cur = partialOvers[partialOvers.length - 1];
    const nextBall = legalInOver + 1;
    lines.push({
      text: `Over ${overNum + 1} in progress — ${cur.runs} run${cur.runs !== 1 ? 's' : ''} so far.`,
      tag: 'over',
      overBall: innLabel ? `${innLabel} ${overNum}.${nextBall}` : `${overNum}.${nextBall}`,
      innings: inningsNum,
      kind: 'over',
      partial: true,
      overNum: overNum + 1,
      runs: cur.runs,
      wickets: cur.wickets,
      score: `${battingTeam} ${teamRuns}/${teamWickets}`,
      need: null,
      team: battingTeam,
    });
  }

  // During the break the caller prints "End of innings 1 … Target" instead.
  if (inningsNum === 1 && match.phase !== 'innings_break' && (match.innings >= 1 || match.inn2?.ballLog?.length)) {
    lines.push({
      text: `Innings ${inningsNum} complete: ${battingTeam} ${inn.runs}/${inn.wickets} (${fmtOvers(inn.balls)} ov).`,
      tag: 'break', overBall: '', innings: inningsNum, kind: 'event',
    });
  }
}

function ballTag(ball: Ball): FeedTag {
  if (isWicketBall(ball)) return 'wicket';
  if (ball.type === 'WD' || ball.type === 'B') return 'extra'; // Wd+4 / 4 byes are extras, not a boundary
  if (ball.type === 'NB' && ball.nbRuns === 'bye') return 'extra';
  if (ball.runs === 6) return 'six';
  if (ball.runs === 4) return 'four';
  if (ball.type === 'NB' || ball.type === 'CD') return 'extra';
  return 'ball';
}

/** ". WICKET! Vinay stumped — Xavier (duck)" for a wicket on a wide / no-ball, else ''. */
function extraWicketText(ball: Ball, bowler: string, nameOf: NameFn): string {
  if (!isWicketBall(ball)) return '';
  const out = ball.dismissedPid ? nameOf(ball.dismissedPid) : 'batsman';
  const mode = (ball.dismissal || 'run_out').replace(/_/g, ' ');
  const by = ball.dismissal === 'stumped' ? ` — ${bowler}` : '';
  return `. WICKET! ${out} ${mode}${by}${ball.isDuck ? ' (duck)' : ''}`;
}

function ballSummary(ball: Ball, bowler: string, nameOf: NameFn): { title: string; detail: string; flags: string[] } {
  const runs = ball.runs || 0;
  const flags = [ball.freeHit && 'FREE HIT', ball.hatTrick && 'HAT-TRICK'].filter(Boolean) as string[];
  if (isWicketBall(ball)) {
    const out = ball.dismissedPid ? nameOf(ball.dismissedPid) : 'Batter';
    const how = formatDismissal(ball, nameOf) || 'out';
    const notes = [
      ball.type === 'WD' && 'off a wide',
      ball.type === 'NB' && 'off a no-ball',
      ball.isDuck && 'duck',
    ].filter(Boolean) as string[];
    return { title: 'WICKET', detail: [out, how, ...notes].join(' · '), flags };
  }
  let title: string;
  let detail = bowler;
  switch (ball.type) {
    case 'WD':
      title = runs ? `Wide +${runs}` : 'Wide';
      break;
    case 'NB':
      title = runs ? `No ball +${runs}${ball.nbRuns === 'bye' ? ' byes' : ''}` : 'No ball';
      break;
    case 'B':
      title = plural(runs, 'bye');
      break;
    case 'CD':
      title = 'Dropped catch';
      detail = `${ball.dropPid ? nameOf(ball.dropPid) : 'Fielder'} · ${runs ? plural(runs, 'run') : 'no run'} · ${bowler}`;
      break;
    default:
      title = runs === 6 ? 'SIX' : runs === 4 ? 'FOUR' : runs === 0 ? 'Dot ball' : plural(runs, 'run');
  }
  return { title, detail, flags };
}

function describeBall(ball: Ball, bowler: string, nameOf: NameFn): string {
  const text = describeDelivery(ball, bowler, nameOf);
  return ball.freeHit ? `FREE HIT — ${text}` : text;
}

function describeDelivery(ball: Ball, bowler: string, nameOf: NameFn): string {
  if (ball.type === 'W') {
    const out = ball.dismissedPid ? nameOf(ball.dismissedPid) : 'batsman';
    const mode = ball.dismissal === 'retired' ? 'retired out' : (ball.dismissal || 'out').replace(/_/g, ' ');
    const runsBit = ball.runs > 0 ? `${ball.runs} run${ball.runs !== 1 ? 's' : ''} — ` : '';
    let line = `${runsBit}WICKET! ${out} ${mode}`;
    if (ball.bowlerPid && ball.dismissal !== 'run_out') line += ` — ${bowler}`;
    if (ball.isDuck) line += ' (duck)';
    if (ball.hatTrick) line += ' — HAT-TRICK!';
    return line + '.';
  }
  if (ball.type === 'WD') {
    const line = ball.runs > 0 ? `Wide from ${bowler}, ${1 + ball.runs} run${1 + ball.runs !== 1 ? 's' : ''}` : `Wide from ${bowler}`;
    return `${line}${extraWicketText(ball, bowler, nameOf)}.`;
  }
  if (ball.type === 'B') return `${ball.runs} bye${ball.runs !== 1 ? 's' : ''} — ${bowler}.`;
  if (ball.type === 'NB') {
    let line = `No-ball from ${bowler}`;
    if (ball.runs > 0) {
      const how = ball.nbRuns === 'bye' ? `${ball.runs} bye${ball.runs !== 1 ? 's' : ''}` : `${ball.runs} off the bat`;
      line += `, ${how} — ${1 + ball.runs} runs`;
    }
    return `${line}${extraWicketText(ball, bowler, nameOf)}.`;
  }
  if (ball.type === 'CD') {
    const fielder = ball.dropPid ? nameOf(ball.dropPid) : 'fielder';
    return ball.runs > 0
      ? `Dropped catch! ${fielder} puts down a chance — ${ball.runs} run${ball.runs !== 1 ? 's' : ''}.`
      : `Dropped catch by ${fielder}.`;
  }
  if (ball.runs === 6) return `SIX! Big hit off ${bowler} — 6 runs.`;
  if (ball.runs === 4) return `FOUR! ${ball.runs} runs off ${bowler}.`;
  if (ball.runs === 0) return `Dot ball — ${bowler}.`;
  return `${ball.runs} run${ball.runs !== 1 ? 's' : ''} off ${bowler}.`;
}

export interface FeedRow {
  line: FeedLine;
  /** Show an innings divider ("1st innings" / "2nd innings") above this row. */
  header: '1st innings' | '2nd innings' | null;
}

/** Feed rows newest first, with an innings divider where the feed moves into an innings. */
export function feedRows(lines: FeedLine[]): FeedRow[] {
  const rows: FeedRow[] = [];
  let shown: number | null = null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    const header = line.kind !== 'event' && !!line.innings && line.innings !== shown;
    if (header) shown = line.innings;
    rows.push({ line, header: header ? (line.innings === 2 ? '2nd innings' : '1st innings') : null });
  }
  return rows;
}

/** Feed tab: newest first, ready to render. */
export function liveFeed(match: Match, nameOf: NameFn, options?: FeedOptions): FeedRow[] {
  return feedRows(buildMatchCommentary(match, nameOf, options));
}
