// The Overs tab's lists (app and website).
import { innings1BattingTeam, inningsOvers, liveOvers, otherTeam, type Match, type OversView } from './engine/index.ts';

/** Each innings' overs, newest first; the innings in progress comes from the live view (with its open over). */
export function inningsList(match: Match): OversView[] {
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
