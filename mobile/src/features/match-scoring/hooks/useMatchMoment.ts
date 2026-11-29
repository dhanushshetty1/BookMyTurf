import { useCallback, useState } from 'react';
import type { Match, NameFn } from '../engine/index.ts';
import { ballsRecorded, momentForBall, type MatchMoment } from '../moments';

/** A moment on screen; `id` is unique per ball, so two sixes in a row both play. */
export type ShownMoment = MatchMoment & { id: number };

interface Tracked {
  match: Match | null;
  identity: string | null;
  moment: ShownMoment | null;
  count: number;
}

/**
 * Watches the match being scored and returns the moment to splash for the ball just
 * recorded. A new ball replaces (or clears) the moment on screen; undo clears it; opening
 * a match, starting a super over and other changes (picking players) show nothing new.
 *
 * `identity` names the match being scored (the record and which super over), so moving
 * to another match is never mistaken for a ball.
 */
export function useMatchMoment(match: Match | null, identity: string | null, nameOf: NameFn) {
  const [tracked, setTracked] = useState<Tracked>({ match, identity, moment: null, count: 0 });

  // Derived from the previous render's match (React's "adjust state on prop change").
  if (tracked.match !== match || tracked.identity !== identity) {
    const prev = tracked.identity === identity ? tracked.match : null;
    let moment: ShownMoment | null = null;
    let count = tracked.count;
    if (prev && match) {
      const balls = ballsRecorded(match) - ballsRecorded(prev);
      if (balls === 0) {
        moment = tracked.moment; // not a ball (players picked, strike swapped): keep it playing
      } else if (balls === 1) {
        const next = momentForBall(prev, match, nameOf);
        if (next) {
          count += 1;
          moment = { ...next, id: count };
        }
      }
    }
    setTracked({ match, identity, moment, count });
  }

  /** Close this moment (it finished or was tapped); a newer one keeps playing. */
  const dismiss = useCallback((done: MatchMoment) => {
    setTracked((t) => (t.moment === done ? { ...t, moment: null } : t));
  }, []);

  return { moment: tracked.moment, dismiss };
}
