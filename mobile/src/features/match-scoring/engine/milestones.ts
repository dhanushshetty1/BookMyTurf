// Batting and partnership milestones: every multiple of 50. They are stored on the
// ball that reached them (`ball.milestones`), so undo removes them with the ball.
import { getPartnershipShares } from './innings.ts';
import type { BattingLine, Innings, Milestone, NameFn, Partnership } from './types.ts';

export const MILESTONE_STEP = 50;

/** Multiples of MILESTONE_STEP passed going from `before` to `after` runs. */
export function crossedMilestones(before: number, after: number): number[] {
  const out: number[] = [];
  for (let v = (Math.floor((before || 0) / MILESTONE_STEP) + 1) * MILESTONE_STEP; v <= (after || 0); v += MILESTONE_STEP) {
    out.push(v);
  }
  return out;
}

/** Milestones reached on one delivery: batter first, then partnership. */
export function ballMilestones({
  batter = null, batterBefore = 0, stand = null, standBefore = 0, inn = null,
}: {
  batter?: BattingLine | null;
  batterBefore?: number;
  stand?: Partnership | null;
  standBefore?: number;
  inn?: Innings | null;
}): Milestone[] {
  const out: Milestone[] = [];
  if (batter) {
    for (const value of crossedMilestones(batterBefore, batter.runs)) {
      out.push({
        kind: 'batter', pid: batter.pid, value,
        runs: batter.runs, balls: batter.balls || 0, fours: batter.fours || 0, sixes: batter.sixes || 0,
      });
    }
  }
  // No partnership milestone for the last man batting alone.
  if (stand?.batter2Pid) {
    for (const value of crossedMilestones(standBefore, stand.runs)) {
      out.push({
        kind: 'partnership', pids: [stand.batter1Pid, stand.batter2Pid], value,
        runs: stand.runs, balls: stand.balls || 0, shares: getPartnershipShares(stand, inn),
      });
    }
  }
  return out;
}

const BATTER_TITLE: Record<number, string> = { 50: 'FIFTY', 100: 'CENTURY', 200: 'DOUBLE CENTURY', 300: 'TRIPLE CENTURY' };

/** FIFTY, CENTURY, 150, DOUBLE CENTURY, … or "100 PARTNERSHIP". */
export function milestoneTitle(ms: Milestone): string {
  if (ms.kind === 'partnership') return `${ms.value} PARTNERSHIP`;
  return BATTER_TITLE[ms.value] || String(ms.value);
}

/** Feed text for one milestone. */
export function describeMilestone(ms: Milestone, nameOf: NameFn) {
  const balls = `${ms.balls} ball${ms.balls === 1 ? '' : 's'}`;
  if (ms.kind === 'partnership') {
    const [a, b] = ms.pids;
    return {
      text: `${ms.value}-run partnership between ${nameOf(a)} & ${nameOf(b)} off ${balls}.`,
      tag: 'partnership',
      value: ms.value,
      title: `${ms.value}-run partnership`,
      detail: `${nameOf(a)} & ${nameOf(b)} · ${balls}`,
    };
  }
  const title = milestoneTitle(ms);
  return {
    text: `${title}! ${nameOf(ms.pid)} reaches ${ms.value} off ${balls} (${ms.fours}×4, ${ms.sixes}×6).`,
    tag: 'milestone',
    value: ms.value,
    title: `${title} · ${nameOf(ms.pid)}`,
    detail: `${ms.value} off ${balls} · ${ms.fours}×4, ${ms.sixes}×6`,
  };
}
