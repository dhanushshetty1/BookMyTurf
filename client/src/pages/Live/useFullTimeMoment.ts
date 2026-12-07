import { useEffect, useRef, useState } from 'react';
import { fullTimeOf, matchStatus, type ScoredMatch } from './cricket';

/** True once, when this match goes from live to finished while the page is open (after the last ball shows). */
export function useFullTimeMoment(record: ScoredMatch | null | undefined) {
  const live = record ? matchStatus(record) === 'live' : null;
  const ended = Boolean(record && fullTimeOf(record));
  const wasLive = useRef(live);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const justEnded = wasLive.current === true && live === false && ended;
    wasLive.current = live;
    if (!justEnded) return undefined;
    const timer = window.setTimeout(() => setShow(true), 1800);
    return () => window.clearTimeout(timer);
  }, [live, ended]);
  return { show: show && live === false, close: () => setShow(false) };
}
