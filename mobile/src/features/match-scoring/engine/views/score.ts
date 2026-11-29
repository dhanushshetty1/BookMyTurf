// Score tab: the hero card, the batters at the crease, the bowler and "This over".
import { dismissalModesFor, getCRR, hatTrickBowler, isFreeHit, isLastManStanding, needs } from '../engine.ts';
import { EMPTY, fmtBowlingEconomy, fmtOvers, fmtStrikeRate, otherTeam, totalExtras } from '../format.ts';
import { isLegalBall } from '../innings.ts';
import { SUPER_OVER_MAX_BALLS, SUPER_OVER_MAX_WICKETS } from '../superOver.ts';
import type { Innings, Match, NameFn, PlayerId } from '../types.ts';
import { ballChip, type BallChip } from './ballChip.ts';

/** Below this many balls a projection swings wildly, so none is shown. */
const PROJECT_AFTER_BALLS = 6;

const ballsWord = (n: number) => `${n} ball${n === 1 ? '' : 's'}`;

/** The stand at the crease; 0 (0) before the pair has faced a ball; null with no striker. */
function livePartnership(match: Match, inn: Innings): { runs: number; balls: number } | null {
  if (!match.striker) return null;
  const list = inn?.partnerships || [];
  const p = list[list.length - 1];
  const crease = [match.striker, match.nonStriker].filter(Boolean).sort().join('|');
  const pair = p ? [p.batter1Pid, p.batter2Pid].filter(Boolean).sort().join('|') : '';
  return p && crease === pair ? p : { runs: 0, balls: 0 };
}

export interface HeroStats {
  runs: number;
  wickets: number;
  balls: number;
  totalBalls: number;
  ballsLeft: number;
  /** 0–1 */
  progress: number;
  /** "2.1 / 5 ov" */
  oversText: string;
  target: number | null;
  /** Right-hand figure: Partnership / Need / Balls left. */
  aside: { label: string; value: string; sub: string };
  /** The three cells under the score: [label, value]. */
  strip: [string, string][];
}

/**
 *   1st innings: aside PARTNERSHIP     strip CRR · PROJECTED · EXTRAS
 *   chase:       aside NEED (off N)    strip CRR · RRR · TARGET
 *   super over:  strip CRR · WKTS LEFT · EXTRAS
 *   no striker yet (a wicket just fell): aside BALLS LEFT
 */
export function heroStats(match: Match): HeroStats {
  const inn = match.innings === 0 ? match.inn1 : match.inn2;
  const runs = inn?.runs || 0;
  const wickets = inn?.wickets || 0;
  const balls = inn?.balls || 0;
  const totalBalls = match.superOverMode ? SUPER_OVER_MAX_BALLS : (match.totalOvers || 0) * 6;
  const ballsLeft = Math.max(0, totalBalls - balls);
  const oversText = `${fmtOvers(balls)} / ${totalBalls / 6} ov`;
  const progress = totalBalls > 0 ? Math.min(1, balls / totalBalls) : 0;
  const crr = getCRR(inn);
  const base = { runs, wickets, balls, totalBalls, ballsLeft, progress, oversText };

  const target = match.innings === 1 ? (match.inn1?.runs || 0) + 1 : null;
  if (target != null) {
    const need = Math.max(0, target - runs);
    const rrr = ballsLeft > 0 ? ((need / ballsLeft) * 6).toFixed(2) : EMPTY;
    return {
      ...base, target,
      aside: { label: 'Need', value: String(need), sub: `off ${ballsWord(ballsLeft)}` },
      strip: [['CRR', crr], ['RRR', rrr], ['Target', String(target)]],
    };
  }

  const p = livePartnership(match, inn);
  const aside = p
    ? { label: 'Partnership', value: String(p.runs || 0), sub: ballsWord(p.balls || 0) }
    : { label: 'Balls left', value: String(ballsLeft), sub: '' };
  const middle: [string, string] = match.superOverMode
    ? ['Wkts left', String(Math.max(0, SUPER_OVER_MAX_WICKETS - wickets))]
    : ['Projected', balls >= PROJECT_AFTER_BALLS ? String(Math.round((runs / balls) * totalBalls)) : EMPTY];
  return {
    ...base, target: null, aside,
    strip: [['CRR', crr], middle, ['Extras', String(totalExtras(inn))]],
  };
}

export interface CreaseBatter {
  role: 'striker' | 'nonStriker';
  pid: PlayerId;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  /** "600" or "–" */
  sr: string;
  onStrike: boolean;
  /** Show a "LAST MAN" tag. */
  lastMan: boolean;
}

export interface ScoreView {
  phase: Match['phase'];
  battingTeam: Match['battingTeam'];
  bowlingTeam: Match['battingTeam'];
  /** 1 or 2 */
  inningsNumber: 1 | 2;
  /** "54/6" */
  score: string;
  /** "2.1" */
  overs: string;
  crr: string;
  extras: number;
  hero: HeroStats;

  /** Striker first. The empty slot (still to be picked) is left out. */
  batters: CreaseBatter[];
  lastManStanding: boolean;
  /** Both batters in, so the strike can be swapped by hand. */
  canSwap: boolean;

  bowler: { pid: PlayerId; name: string; overs: string; runs: number; wickets: number; economy: string } | null;
  /** This over's balls, then `emptySlots` legal balls still to come. */
  thisOver: { balls: BallChip[]; emptySlots: number };

  freeHit: boolean;
  /** pid of the bowler on a hat-trick. */
  hatTrickBowler: PlayerId | null;
  /** What to pick before the next ball. */
  needs: ReturnType<typeof needs>;
  /** Modes the OUT sheet should offer now (fewer on a free hit). */
  dismissalModes: ReturnType<typeof dismissalModesFor>;
  canUndo: boolean;
}

/** Everything the Score tab shows. */
export function scoreView(match: Match, nameOf: NameFn): ScoreView {
  const inn = match.innings === 0 ? match.inn1 : match.inn2;
  const lastMan = isLastManStanding(match);

  const batter = (pid: PlayerId | null, role: 'striker' | 'nonStriker'): CreaseBatter | null => {
    if (!pid) return null;
    const b = inn.batting.find(x => x.pid === pid) || { runs: 0, balls: 0, fours: 0, sixes: 0 };
    return {
      role, pid, name: nameOf(pid),
      runs: b.runs, balls: b.balls, fours: b.fours || 0, sixes: b.sixes || 0,
      sr: fmtStrikeRate(b.runs, b.balls),
      onStrike: role === 'striker',
      lastMan,
    };
  };
  const batters = [batter(match.striker, 'striker'), lastMan ? null : batter(match.nonStriker, 'nonStriker')]
    .filter((x): x is CreaseBatter => !!x);

  const bpid = match.currentBowler;
  const bw = bpid ? inn.bowling.find(x => x.pid === bpid) || { balls: 0, runs: 0, wickets: 0 } : null;
  const overBalls = match.overBalls || [];

  return {
    phase: match.phase,
    battingTeam: match.battingTeam,
    bowlingTeam: otherTeam(match.battingTeam),
    inningsNumber: match.innings === 0 ? 1 : 2,
    score: `${inn.runs}/${inn.wickets}`,
    overs: fmtOvers(inn.balls),
    crr: getCRR(inn),
    extras: totalExtras(inn),
    hero: heroStats(match),
    batters,
    lastManStanding: lastMan,
    canSwap: !!(match.striker && match.nonStriker && !lastMan),
    bowler: bw && bpid
      ? { pid: bpid, name: nameOf(bpid), overs: fmtOvers(bw.balls), runs: bw.runs, wickets: bw.wickets, economy: fmtBowlingEconomy(bw.runs, bw.balls) }
      : null,
    thisOver: {
      balls: overBalls.map(ballChip),
      emptySlots: Math.max(0, 6 - overBalls.filter(isLegalBall).length),
    },
    freeHit: isFreeHit(match),
    hatTrickBowler: hatTrickBowler(match),
    needs: needs(match),
    dismissalModes: dismissalModesFor(match),
    canUndo: overBalls.length > 0 || match.phase === 'innings_break',
  };
}
