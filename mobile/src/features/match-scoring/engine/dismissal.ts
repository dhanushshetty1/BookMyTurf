// Dismissal modes and how a dismissal reads on the scorecard.
import { isWicketBall } from './innings.ts';
import type { Ball, DismissalMode, Innings, NameFn, PlayerId } from './types.ts';

export interface DismissalModeInfo {
  id: DismissalMode;
  label: string;
  /** The OUT flow asks for a fielder (wicketkeeper for stumped). */
  needsFielder: boolean;
}

/** All dismissal modes offered by the OUT sheet. */
export const DISMISSAL_MODES: readonly DismissalModeInfo[] = [
  { id: 'bowled', label: 'Bowled', needsFielder: false },
  { id: 'caught', label: 'Caught', needsFielder: true },
  { id: 'lbw', label: 'LBW', needsFielder: false },
  { id: 'run_out', label: 'Run Out', needsFielder: true },
  { id: 'stumped', label: 'Stumped', needsFielder: true },
  { id: 'hit_wicket', label: 'Hit Wicket', needsFielder: false },
  { id: 'handled', label: 'Handled the Ball', needsFielder: false },
  { id: 'obstructed', label: 'Obstructing Field', needsFielder: false },
  { id: 'hit_twice', label: 'Hit the Ball Twice', needsFielder: false },
  { id: 'timed_out', label: 'Timed Out', needsFielder: false },
  { id: 'retired', label: 'Retired Out', needsFielder: false },
];

/** Dismissals credited to the bowler (wickets column, hat-tricks). */
export const BOWLER_WICKET_MODES: ReadonlySet<DismissalMode> = new Set<DismissalMode>(['bowled', 'caught', 'lbw', 'stumped', 'hit_wicket']);

/** A wicket between deliveries: no ball for the over, batter, bowler or partnership. */
export const NOT_A_BALL_DISMISSALS: ReadonlySet<DismissalMode> = new Set<DismissalMode>(['retired', 'timed_out']);

/** On a free hit the batter can only be out the ways a no-ball allows (plus the non-ball ones). */
export const FREE_HIT_DISMISSALS: ReadonlySet<DismissalMode> = new Set<DismissalMode>(['run_out', 'obstructed', 'handled', 'hit_twice', 'retired', 'timed_out']);

/** Dismissals possible off a wide. */
export const WIDE_DISMISSALS: readonly DismissalMode[] = ['stumped', 'run_out'];

/**
 * Dismissals where either batter may be the one out with no fielder involved — the UI
 * should ask who is out. (Run out also asks, after the fielder.)
 */
export const CHOOSE_OUT_BATTER: ReadonlySet<DismissalMode> = new Set<DismissalMode>(['retired', 'obstructed']);

/** "run_out" → "Run Out". */
export function modeLabelOf(mode: DismissalMode): string {
  return mode.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

/** The wicket ball for a dismissed batter. */
export function findWicketBall(inn: Innings | null | undefined, batterPid: PlayerId): Ball | null {
  if (!inn || !batterPid) return null;
  return (inn.ballLog || []).find(b => isWicketBall(b) && b.dismissedPid === batterPid) || null;
}

/** Standard dismissal line: "c Fielder b Bowler", "b Bowler", "run out (Fielder)", … */
export function formatDismissal(ball: Ball | null | undefined, nameFn: NameFn): string {
  if (!ball) return '';
  const bowler = ball.bowlerPid ? nameFn(ball.bowlerPid) : '';
  const fielder = ball.fielderPid ? nameFn(ball.fielderPid) : '';

  switch (ball.dismissal) {
    case 'bowled':
      return bowler ? `b ${bowler}` : 'bowled';
    case 'lbw':
      return bowler ? `lbw b ${bowler}` : 'lbw';
    case 'caught':
      if (fielder && bowler) return `c ${fielder} b ${bowler}`;
      if (bowler) return `c & b ${bowler}`;
      return 'caught';
    case 'stumped':
      if (fielder && bowler) return `st ${fielder} b ${bowler}`;
      return 'stumped';
    case 'run_out': {
      const base = fielder ? `run out (${fielder})` : 'run out';
      return ball.runs > 0 ? `${ball.runs} run${ball.runs !== 1 ? 's' : ''}, ${base}` : base;
    }
    case 'hit_wicket':
      return bowler ? `hit wicket b ${bowler}` : 'hit wicket';
    case 'handled':
      return 'handled the ball';
    case 'obstructed':
      return 'obstructing the field';
    case 'hit_twice':
      return 'hit the ball twice';
    case 'timed_out':
      return 'timed out';
    case 'retired':
      return 'retired out';
    default:
      return (ball.dismissal || 'out').replace(/_/g, ' ');
  }
}
