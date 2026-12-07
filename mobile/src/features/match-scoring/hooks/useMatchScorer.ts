import { useCallback, useEffect, useRef, useState } from 'react';
import { createScorer, createSuperOver, type Scorer } from '../engine/index.ts';
import { syncerFor } from '../live/liveSync';
import { loadMatch, saveMatch } from '../storage';
import { canPlaySuperOver, matchStatus, scoringTarget, withActiveMatch } from '../teams';
import type { ScoredMatch } from '../types';

type LoadState = 'loading' | 'ready' | 'missing';

/**
 * Loads a saved match (scored by `userId`) and drives the engine's scorer for it. Every change is saved on
 * the phone straight away, so closing the app never loses a ball, then uploaded for
 * people watching live (see live/syncer.ts).
 */
export function useMatchScorer(id: string | undefined, userId: string | null) {
  const [record, setRecord] = useState<ScoredMatch | null>(null);
  const [scorer, setScorer] = useState<Scorer | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [saveError, setSaveError] = useState('');
  // Bumped to read the match from storage again (after loading the server's copy).
  const [loadCount, setLoadCount] = useState(0);
  // The latest record for the scorer's change callback (it outlives renders).
  const recordRef = useRef<ScoredMatch | null>(null);

  const persist = useCallback((next: ScoredMatch) => {
    recordRef.current = next;
    setRecord(next);
    saveMatch(next).then(
      () => {
        setSaveError('');
        syncerFor(next.id).push(next);
      },
      () => setSaveError('This phone could not save the last change. Free up some space and keep scoring.'),
    );
  }, []);

  const attachScorer = useCallback((rec: ScoredMatch) => {
    setScorer(createScorer(scoringTarget(rec), {
      onChange: (match) => {
        const current = recordRef.current;
        if (current) persist(withActiveMatch(current, match));
      },
    }));
  }, [persist]);

  useEffect(() => {
    let alive = true;
    if (!id) return;
    loadMatch(id).then((rec) => {
      if (!alive) return;
      if (!rec) { setLoadState('missing'); return; }
      recordRef.current = rec;
      setRecord(rec);
      attachScorer(rec);
      setLoadState('ready');
      // Catch viewers up on anything scored while offline; an old finished match is only
      // kept current if it was shared before. Another account's match is never uploaded.
      if (rec.userId === userId) syncerFor(rec.id).push(rec, { share: matchStatus(rec) === 'live' });
    });
    return () => { alive = false; };
  }, [id, userId, attachScorer, loadCount]);

  /** After a tie: a fresh super over, scored with its own scorer. */
  const startSuperOver = useCallback(() => {
    const current = recordRef.current;
    if (!current || !canPlaySuperOver(current)) return;
    const superOver = createSuperOver(current.match, (current.superOver?.sequence || 0) + 1);
    const next = { ...current, superOver, updatedAt: new Date().toISOString() };
    persist(next);
    attachScorer(next);
  }, [attachScorer, persist]);

  /** Reads the match from the phone again (its saved copy was replaced). */
  const reload = useCallback(() => setLoadCount((n) => n + 1), []);

  return { record, scorer, loadState: id ? loadState : 'missing', saveError, startSuperOver, reload };
}
