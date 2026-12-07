import { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import { liveMatchService, type WatchedMatch } from '../../services/liveMatchService';
import { apiErrorMessage } from '../../utils/apiError';
import { activeMatch, toRecord, type ScoredMatch } from './cricket';
import { rememberWatched } from './watched';

const PLAY_POLL_MS = 5_000;
const BREAK_POLL_MS = 15_000;
const DONE_POLL_MS = 30_000;
const JITTER_MS = 1_000;
const MAX_FAIL_POLL_MS = 30_000;

export interface WatchState {
  match: WatchedMatch | null;
  record: ScoredMatch | null;
  loading: boolean;
  error: string;
  /** The last check failed: the score shown may be behind. */
  stale: boolean;
}

const nextDelay = (match: WatchedMatch | null, record: ScoredMatch | null) => {
  if (!match || !record) return null;
  if (match.status === 'done') return DONE_POLL_MS;
  return activeMatch(record).phase === 'innings_break' ? BREAK_POLL_MS : PLAY_POLL_MS;
};

/**
 * Follows a live match by code while the tab is visible: a small "anything new?" check every
 * ~5 s that downloads the match only when it changed, slower between innings and after the
 * result, backing off when offline. Hidden tabs stop checking until they're shown again.
 */
export function useWatchMatch(code: string | null, userId: string) {
  const [state, setState] = useState<WatchState>({ match: null, record: null, loading: true, error: '', stale: false });

  useEffect(() => {
    if (!code) {
      setState({ match: null, record: null, loading: false, error: 'This is not a match code.', stale: false });
      return undefined;
    }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    let failures = 0;
    let current: WatchedMatch | null = null;
    let currentRecord: ScoredMatch | null = null;

    const schedule = (ms: number | null) => {
      if (timer) clearTimeout(timer);
      timer = undefined;
      if (stopped || ms === null) return;
      timer = setTimeout(() => { void check(); }, ms + Math.random() * JITTER_MS);
    };

    const check = async () => {
      if (stopped || inFlight || document.visibilityState === 'hidden') return;
      inFlight = true;
      try {
        const reply = await liveMatchService.watch(code, current?.version);
        if (stopped) return;
        failures = 0;
        if (reply.changed) {
          const record = toRecord(reply.match.state);
          current = reply.match;
          currentRecord = record;
          setState({
            match: reply.match, record, loading: false, stale: false,
            error: record ? '' : 'This match was scored with a newer app version. Refresh the page to watch it.',
          });
          rememberWatched(userId, reply.match);
        } else {
          setState((s) => (s.stale ? { ...s, stale: false } : s));
        }
        schedule(nextDelay(current, currentRecord));
      } catch (error) {
        if (stopped) return;
        const status = isAxiosError(error) ? error.response?.status : undefined;
        if (status === 404 || status === 400) {
          setState({ match: null, record: null, loading: false, stale: false, error: apiErrorMessage(error, 'No match has this code.') });
          return;
        }
        failures += 1;
        setState((s) => ({
          ...s, loading: false, stale: !!s.match,
          error: s.match ? '' : apiErrorMessage(error, 'Could not load the match. Check your connection.'),
        }));
        schedule(Math.min(PLAY_POLL_MS * 2 ** failures, MAX_FAIL_POLL_MS));
      } finally {
        inFlight = false;
      }
    };

    setState({ match: null, record: null, loading: true, error: '', stale: false });
    void check();
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [code, userId]);

  return state;
}
