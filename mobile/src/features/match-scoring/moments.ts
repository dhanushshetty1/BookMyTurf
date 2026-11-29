// Match moments: the splash card shown over the score card after a big ball (six, four,
// wicket, bowled, hat-trick, no-ball, a batter or partnership milestone), and the strip
// pinned under it while a free hit or a hat-trick ball is next.
// Designs: mobile/design/match-moments (see its README for which card is which).
import {
  DISMISSAL_MODES, fmtOvers, formatDismissal, isFreeHit, milestoneTitle,
  type Ball, type BattingLine, type Innings, type Match, type Milestone, type NameFn, type PlayerId, type ScoreView,
} from './engine/index.ts';

export type MomentKind =
  | 'hatTrick' | 'bowled' | 'wicket' | 'six' | 'four' | 'noBall'
  | 'fifty' | 'century' | 'bigScore' | 'partnership';

export interface MatchMoment {
  kind: MomentKind;
  /** Small line above the headline: "BOUNDARY", "WICKET · CAUGHT", "3 IN 3". */
  kicker: string;
  /** The big word or number: "SIX", "OUT!", "50". */
  headline: string;
  /** Two stacked words beside a milestone number: ["FIFTY", "UP"]. */
  beside?: [string, string];
  /** Who and how: "Ravi · 34 (18)", "Kiran · c Arun b Vijay". */
  detail: string;
  /** FREE HIT tag in the corner: this ball was a free hit. */
  freeHit: boolean;
  /**
   * Strip along the bottom: a second milestone on the same ball, the hat-trick's three
   * victims, or "FREE HIT NEXT BALL" after a no-ball.
   */
  strip?: string;
}

/** Deliveries (and between-ball wickets) recorded in both innings of one match. */
export const ballsRecorded = (match: Match) => (match.inn1?.ballLog?.length || 0) + (match.inn2?.ballLog?.length || 0);

const BIG_SCORE_WORDS: Record<number, [string, string]> = {
  150: ['ONE', 'FIFTY'],
  200: ['DOUBLE', 'CENTURY'],
  250: ['TWO', 'FIFTY'],
  300: ['TRIPLE', 'CENTURY'],
};

const modeLabel = (ball: Ball) =>
  (DISMISSAL_MODES.find((m) => m.id === ball.dismissal)?.label || 'Out').toUpperCase();

const scoreOf = (line: Pick<BattingLine, 'runs' | 'balls'>) => `${line.runs} (${line.balls})`;

/** Runs the striker hit off this ball (not wides, byes or no-ball byes). */
const batRunsOf = (ball: Ball) =>
  ball.type === 'R' || ball.type === 'CD' || (ball.type === 'NB' && ball.nbRuns !== 'bye') ? ball.runs : 0;

function stripFor(ms: Milestone, nameOf: NameFn): string {
  const who = ms.kind === 'partnership' ? `${nameOf(ms.pids[0])} & ${nameOf(ms.pids[1])}` : nameOf(ms.pid);
  return `${milestoneTitle(ms)} · ${who}`.toUpperCase();
}

function milestoneMoment(ms: Milestone, nameOf: NameFn): MatchMoment {
  const headline = String(ms.value);
  if (ms.kind === 'partnership') {
    return {
      kind: 'partnership', kicker: 'PARTNERSHIP', headline, beside: ['RUN', 'STAND'], freeHit: false,
      detail: `${nameOf(ms.pids[0])} & ${nameOf(ms.pids[1])} · ${scoreOf(ms)}`,
    };
  }
  const name = nameOf(ms.pid);
  const boundaries = `${ms.fours}×4 ${ms.sixes}×6`;
  if (ms.value === 50) {
    return { kind: 'fifty', kicker: 'MILESTONE', headline, beside: ['FIFTY', 'UP'], freeHit: false, detail: `${name} · ${scoreOf(ms)} · ${boundaries}` };
  }
  if (ms.value === 100) {
    return { kind: 'century', kicker: 'MILESTONE', headline, beside: ['TON', 'UP'], freeHit: false, detail: `${name} · ${scoreOf(ms)} · ${boundaries}` };
  }
  return {
    kind: 'bigScore', kicker: 'MILESTONE', headline, beside: BIG_SCORE_WORDS[ms.value] || ['AND', 'COUNTING'], freeHit: false,
    detail: `${name} · ${scoreOf(ms)}`,
  };
}

/** A wicket, the bowler's hat-trick, or a bowled. */
function wicketMoment(ball: Ball, inn: Innings, nameOf: NameFn): MatchMoment {
  const out = ball.dismissedPid ? nameOf(ball.dismissedPid) : 'Batter';
  const how = formatDismissal(ball, nameOf);
  if (ball.hatTrick && ball.bowlerPid) {
    const bowler = ball.bowlerPid;
    const figures = inn.bowling.find((b) => b.pid === bowler);
    const detail = figures
      ? `${nameOf(bowler)} · ${figures.wickets}-${figures.runs} (${fmtOvers(figures.balls)})`
      : nameOf(bowler);
    // The bowler's last three wickets are the three in a row (this ball is the third).
    const victims = inn.ballLog
      .filter((b) => b.legal && b.dismissal && b.bowlerPid === bowler && b.dismissedPid)
      .slice(-3)
      .map((b) => nameOf(b.dismissedPid as PlayerId));
    return {
      kind: 'hatTrick', kicker: '3 IN 3', headline: 'HAT-TRICK', detail, freeHit: !!ball.freeHit,
      strip: victims.length === 3 ? victims.join(' · ').toUpperCase() : undefined,
    };
  }
  if (ball.dismissal === 'bowled') {
    return { kind: 'bowled', kicker: 'WICKET', headline: 'BOWLED', detail: `${out} · ${how}`, freeHit: !!ball.freeHit };
  }
  return { kind: 'wicket', kicker: `WICKET · ${modeLabel(ball)}`, headline: 'OUT!', detail: `${out} · ${how}`, freeHit: !!ball.freeHit };
}

/**
 * The moment for the one ball recorded between `before` and `after` (states of the same
 * match), or null when there is nothing to celebrate or it was not exactly one new ball
 * (undo, loading, innings start). Priority, one card per ball:
 *   hat-trick > bowled > other wicket > batter milestone > six > four > partnership > no-ball.
 * A milestone that loses out is shown as the card's bottom strip.
 */
export function momentForBall(before: Match, after: Match, nameOf: NameFn): MatchMoment | null {
  if (ballsRecorded(after) !== ballsRecorded(before) + 1) return null;
  const inn = (after.inn2?.ballLog?.length || 0) > (before.inn2?.ballLog?.length || 0) ? after.inn2 : after.inn1;
  const ball = inn.ballLog[inn.ballLog.length - 1];
  if (!ball) return null;

  const milestones = ball.milestones || [];
  const batterMs = milestones.find((m) => m.kind === 'batter');
  const standMs = milestones.find((m) => m.kind === 'partnership');

  if (ball.dismissal) {
    const first = milestones[0];
    const moment = wicketMoment(ball, inn, nameOf);
    // A hat-trick's strip names its victims; other wickets carry a milestone if any.
    return first && !moment.strip ? { ...moment, strip: stripFor(first, nameOf) } : moment;
  }
  if (batterMs) {
    const moment = milestoneMoment(batterMs, nameOf);
    return standMs ? { ...moment, strip: stripFor(standMs, nameOf) } : moment;
  }

  const batRuns = batRunsOf(ball);
  if (batRuns === 6 || batRuns === 4) {
    const striker: PlayerId | null = before.striker;
    const line = striker ? inn.batting.find((b) => b.pid === striker) : undefined;
    const moment: MatchMoment = {
      kind: batRuns === 6 ? 'six' : 'four',
      kicker: ball.type === 'NB' ? 'BOUNDARY · NO BALL' : 'BOUNDARY',
      headline: batRuns === 6 ? 'SIX' : 'FOUR',
      detail: line && striker ? `${nameOf(striker)} · ${scoreOf(line)}` : `${batRuns} runs`,
      freeHit: !!ball.freeHit,
    };
    return standMs ? { ...moment, strip: stripFor(standMs, nameOf) } : moment;
  }
  if (standMs) return milestoneMoment(standMs, nameOf);

  if (ball.type === 'NB') {
    const freeHitNext = after.phase === 'play' && isFreeHit(after);
    const total = 1 + ball.runs;
    return {
      kind: 'noBall', kicker: `EXTRA · +${total}`, headline: 'NO BALL', freeHit: !!ball.freeHit,
      detail: `${ball.bowlerPid ? `${nameOf(ball.bowlerPid)} · ` : ''}${total} run${total === 1 ? '' : 's'} to the total`,
      strip: freeHitNext ? 'FREE HIT NEXT BALL' : undefined,
    };
  }
  return null;
}

export type PinnedNotice = { kind: 'freeHit' } | { kind: 'hatTrick'; bowler: string };

/**
 * The strip pinned under the score card until the next delivery: a free hit, or a bowler
 * on a hat-trick. A free hit wins: the bowler can't take a wicket off it.
 */
export function pinnedNotice(match: Match, view: Pick<ScoreView, 'freeHit' | 'hatTrickBowler'>, nameOf: NameFn): PinnedNotice | null {
  if (match.phase !== 'play') return null;
  if (view.freeHit) return { kind: 'freeHit' };
  if (view.hatTrickBowler) return { kind: 'hatTrick', bowler: nameOf(view.hatTrickBowler) };
  return null;
}

/** Screen-reader text for a moment. */
export const momentLabel = (m: MatchMoment) =>
  [m.headline, m.beside?.join(' '), m.detail, m.freeHit ? 'Free hit' : '', m.strip]
    .filter(Boolean).join('. ');
