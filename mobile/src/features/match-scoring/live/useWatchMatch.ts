import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { apiErrorMessage } from '../../../services/api';
import { activeMatch } from '../teams';
import type { ScoredMatch } from '../types';
import { liveMatchApi, type WatchedMatch } from './api';
import { rememberWatched } from './watched';
import { recordFromServer } from './payload';

/** How often an open match checks for new balls, plus up to JITTER_MS so phones spread out. */
export const PLAY_POLL_MS = 5_000;
/** Between innings nothing changes for a while. */
export const BREAK_POLL_MS = 15_000;
/** After the result, only a super over (on a tie) or a correction can still come. */
export const DONE_POLL_MS = 30_000;
const JITTER_MS = 1_000;
const MAX_FAIL_POLL_MS = 30_000;

export interface WatchState {
  match: WatchedMatch | null;
  /** The match ready for the score screens; null until loaded or if this app can't read it. */
  record: ScoredMatch | null;
  loading: boolean;
  /** Set when the code is wrong or the match can't be shown. */
  error: string;
  /** The last check failed (offline); the score shown may be behind. */
  stale: boolean;
}

const nextDelay = (match: WatchedMatch | null, record: ScoredMatch | null) => {
  if (!match || !record) return null; // nothing this app can show: stop
  if (match.status === 'done') return DONE_POLL_MS;
  return activeMatch(record).phase === 'innings_break' ? BREAK_POLL_MS : PLAY_POLL_MS;
};

/**
 * Follows a live match by its code while the screen is in view and the app is in front:
 * a small "anything new?" check every ~5 s that downloads the match only when it changed,
 * slower between innings and after the result, and backing off while offline.
 */
export function useWatchMatch(code: string | null, userId: string | null) {
  const [state, setState] = useState<WatchState>({ match: null, record: null, loading: true, error: '', stale: false });

  useFocusEffect(useCallback(() => {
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
      if (stopped || inFlight) return;
      // In the background: wait for the app to come back (the listener below checks then).
      if (AppState.currentState !== 'active') return;
      inFlight = true;
      try {
        const reply = await liveMatchApi.watch(code, current?.version);
        if (stopped) return;
        failures = 0;
        if (reply.changed) {
          // A copy to look at: it belongs to nobody on this phone (continuing it reads it again).
          const record = recordFromServer(reply.match.state, null);
          current = reply.match;
          currentRecord = record;
          setState({
            match: reply.match, record, loading: false, stale: false,
            error: record ? '' : 'This match needs a newer version of the app. Update TurfArena to watch it.',
          });
          void rememberWatched(userId, reply.match);
        } else {
          setState((s) => (s.stale ? { ...s, stale: false } : s));
        }
        schedule(nextDelay(current, currentRecord));
      } catch (error) {
        if (stopped) return;
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (status === 404 || status === 400) {
          setState({ match: null, record: null, loading: false, stale: false, error: apiErrorMessage(error, 'No match has this code.') });
          return; // a wrong code never starts working: stop checking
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

    void check();
    const subscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active' && !inFlight) void check();
    });
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, [code, userId]));

  return state;
}
