// Scoring-screen decisions kept free of React Native, so the screen and the tests share them.
import {
  availableBatters, currentInnings, DISMISSAL_MODES, eligibleBowlers, fmtOvers, FREE_HIT_DISMISSALS, needs, WIDE_DISMISSALS,
  type DismissalMode, type DismissalModeInfo, type Match, type NameFn, type NbRuns, type PlayerId, type ScoreView, type Scorer,
} from './engine/index.ts';

export interface ChoiceOption {
  id: string;
  label: string;
  /** A short line under the label, e.g. bowling figures. */
  meta?: string;
}

export interface PlayerNeed {
  role: 'striker' | 'nonStriker' | 'bowler';
  title: string;
  hint: string;
  options: ChoiceOption[];
}

/** Who has to be picked before the next ball (striker, then non-striker, then bowler), or null. */
export function nextPlayerNeed(match: Match, nameOf: NameFn, teamName: (side: 'batting' | 'bowling') => string): PlayerNeed | null {
  if (match.phase !== 'play') return null;
  const need = needs(match);
  const inn = currentInnings(match);
  const batters = (role: 'striker' | 'nonStriker'): ChoiceOption[] =>
    availableBatters(match, role).map((pid: PlayerId) => ({ id: pid, label: nameOf(pid) }));

  if (need.needStriker) {
    const opening = inn.batting.length === 0;
    return {
      role: 'striker',
      title: opening ? 'Opening batter on strike' : 'Next batter in',
      hint: `${teamName('batting')} · ${opening ? 'who faces the first ball?' : 'who comes in?'}`,
      options: batters('striker'),
    };
  }
  if (need.needNonStriker) {
    return { role: 'nonStriker', title: 'Non-striker', hint: 'Who is at the other end?', options: batters('nonStriker') };
  }
  if (need.needBowler) {
    const overNo = Math.floor(inn.balls / 6) + 1;
    const limit = match.superOverMode ? 1 : match.maxOvBowler;
    return {
      role: 'bowler',
      title: match.superOverMode ? 'Bowler for the super over' : `Bowler for over ${overNo}`,
      hint: `${teamName('bowling')} · up to ${limit} over${limit === 1 ? '' : 's'} each, not two in a row.`,
      options: eligibleBowlers(match).map((pid) => {
        const line = inn.bowling.find((b) => b.pid === pid);
        return { id: pid, label: nameOf(pid), meta: line?.balls ? `${fmtOvers(line.balls)} ov · ${line.runs}/${line.wickets}` : 'Yet to bowl' };
      }),
    };
  }
  return null;
}

export type ExtraKind = 'wide' | 'noball' | 'bye' | 'drop';

export type ExtraEntry =
  | { kind: 'wide'; runs: number }
  | { kind: 'noball'; runs: number; nbRuns: NbRuns }
  | { kind: 'bye'; runs: number }
  | { kind: 'drop'; runs: number; fielderPid: string | null };

/** Run buttons each extra offers. */
export const EXTRA_RUNS: Record<ExtraKind, number[]> = {
  wide: [0, 1, 2, 3, 4, 5],
  noball: [0, 1, 2, 3, 4, 5, 6],
  bye: [1, 2, 3, 4, 5, 6],
  drop: [0, 1, 2, 3, 4, 5, 6],
};

export function applyExtra(scorer: Scorer, entry: ExtraEntry): Match {
  if (entry.kind === 'wide') return scorer.wide(entry.runs);
  if (entry.kind === 'noball') return scorer.noBall(entry.runs, entry.nbRuns);
  if (entry.kind === 'bye') return scorer.byes(entry.runs);
  return scorer.droppedCatch(entry.runs, entry.fielderPid);
}

export type WicketDelivery = 'legal' | 'wide' | 'noball';

export interface WicketEntry {
  delivery: WicketDelivery;
  mode: DismissalMode;
  fielderPid: string | null;
  outPid: string | null;
  /** Runs completed before a run out. */
  runs: number;
}

/** The modes the laws allow on this delivery (fewer on a free hit, wide or no ball). */
export function wicketModesFor(delivery: WicketDelivery, view: ScoreView): DismissalModeInfo[] {
  if (delivery === 'legal') return view.dismissalModes;
  const allowed = (m: DismissalModeInfo) => (delivery === 'wide' ? WIDE_DISMISSALS.includes(m.id) : m.id === 'run_out')
    && (!view.freeHit || FREE_HIT_DISMISSALS.has(m.id));
  return DISMISSAL_MODES.filter(allowed);
}

export function applyWicket(scorer: Scorer, match: Match, { delivery, mode, fielderPid, outPid, runs }: WicketEntry): Match {
  // Caught by the bowler reads "c & b" on the card.
  const fielder = mode === 'caught' && fielderPid === match.currentBowler ? null : fielderPid;
  if (delivery === 'wide') return scorer.wideWicket({ mode, runs, fielderPid: fielder, outPid });
  if (delivery === 'noball') return scorer.noBallRunOut({ nbRuns: 'bat', runs, fielderPid: fielder, outPid });
  return scorer.wicket({ mode, fielderPid: fielder, outPid, runs });
}

/**
 * Stable rows for the batters at the crease: each keeps their row as the strike changes
 * (so rows don't swap on every single), and a new batter takes the row of the one who is
 * out. `slots` is the previous result (null = an empty row); returns the new slots.
 */
export function creaseSlots(slots: (PlayerId | null)[], atCrease: PlayerId[]): (PlayerId | null)[] {
  const next = slots.map((pid) => (pid && atCrease.includes(pid) ? pid : null));
  for (const pid of atCrease) {
    if (next.includes(pid)) continue;
    const free = next.indexOf(null);
    if (free >= 0) next[free] = pid;
    else next.push(pid);
  }
  return next;
}

/**
 * Runs-per-over chart scale: the top of the axis (a multiple of 6, at least 6) and its
 * three gridlines (0, half, top), so a 13-run over reads against 0 · 9 · 18.
 */
export function runsAxis(maxRuns: number): { top: number; ticks: [number, number, number] } {
  const top = Math.max(6, Math.ceil(Math.max(0, maxRuns) / 6) * 6);
  return { top, ticks: [0, top / 2, top] };
}

/** Over numbers to label under the chart: all of a short innings, else 1, 5, 10, … and the last. */
export function overTicks(totalOvers: number): number[] {
  if (totalOvers <= 12) return Array.from({ length: totalOvers }, (_, i) => i + 1);
  const ticks = [1];
  for (let n = 5; n <= totalOvers; n += 5) ticks.push(n);
  if (ticks[ticks.length - 1] !== totalOvers) {
    // Keep the last over, dropping a multiple of 5 that would sit right next to it.
    if (totalOvers - ticks[ticks.length - 1] < 2) ticks.pop();
    ticks.push(totalOvers);
  }
  return ticks;
}
