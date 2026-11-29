// What a ball shows as a chip ("This over", Overs rows, Feed).
import { isWicketBall } from '../innings.ts';
import type { Ball } from '../types.ts';

/**
 * Chip kind, for colouring:
 * dot · run · four · six · wicket · wide · noball · bye · drop
 */
export type BallChipKind = 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'wide' | 'noball' | 'bye' | 'drop';

/**
 * Chip key, e.g. "0", "4", "W", "W2" (2 runs + run out), "Wd", "W1" (wide + 1),
 * "WdW" (wicket off a wide), "Nb", "N2", "N2b" (no-ball + 2 byes), "NW", "Cd", "C1", "2b".
 */
export function ballChipKey(ball: Ball | null | undefined): string {
  if (!ball) return '0';
  if (ball.type === 'W') return ball.runs > 0 ? `W${ball.runs}` : 'W';
  if (ball.type === 'WD' && isWicketBall(ball)) return 'WdW';
  if (ball.type === 'WD') return ball.runs > 0 ? `W${ball.runs}` : 'Wd';
  if (ball.type === 'NB' && isWicketBall(ball)) return 'NW';
  if (ball.type === 'NB') return ball.runs > 0 ? `N${ball.runs}${ball.nbRuns === 'bye' ? 'b' : ''}` : 'Nb';
  if (ball.type === 'CD') return ball.runs > 0 ? `C${ball.runs}` : 'Cd';
  if (ball.type === 'B') return `${ball.runs}b`;
  if (ball.runs === 0) return '0';
  return String(ball.runs);
}

/** Text on the chip. A dot ball shows "·". */
export function ballChipLabel(ball: Ball | null | undefined): string {
  if (!ball) return '·';
  const key = ballChipKey(ball);
  if (key === '0') return '·';
  return key;
}

export function ballChipKind(ball: Ball | null | undefined): BallChipKind {
  if (!ball) return 'dot';
  if (isWicketBall(ball)) return 'wicket';
  if (ball.type === 'WD') return 'wide';
  if (ball.type === 'NB') return 'noball';
  if (ball.type === 'B') return 'bye';
  if (ball.type === 'CD') return 'drop';
  if (ball.runs === 6) return 'six';
  if (ball.runs === 4) return 'four';
  return ball.runs === 0 ? 'dot' : 'run';
}

/** Suggested chip colours (background / text) by kind, as in the app. */
export const CHIP_COLORS: Record<BallChipKind, { bg: string; fg: string }> = {
  dot: { bg: '#E9EAEC', fg: '#9CA3AF' },
  run: { bg: '#F1F5F9', fg: '#64748B' },
  four: { bg: '#DCFCE7', fg: '#16A34A' },
  six: { bg: '#F3E8FF', fg: '#9333EA' },
  wicket: { bg: '#FEE2E2', fg: '#DC2626' },
  wide: { bg: '#FEF3C7', fg: '#D97706' },
  noball: { bg: '#FFEDD5', fg: '#EA580C' },
  bye: { bg: '#FEF3C7', fg: '#D97706' },
  drop: { bg: '#FEF3C7', fg: '#D97706' },
};

export interface BallChip {
  label: string;
  kind: BallChipKind;
  ball: Ball;
}

export function ballChip(ball: Ball): BallChip {
  // Never expose the undo snapshot to the UI layer.
  const { _snap: _s, ...clean } = ball;
  return { label: ballChipLabel(ball), kind: ballChipKind(ball), ball: clean };
}
