import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { listMatches } from '../storage';
import type { MatchSummary } from '../types';

/** This account's matches on this phone, refreshed whenever the screen comes back into view. */
export function useSavedMatches(userId: string | null) {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  useFocusEffect(useCallback(() => {
    let alive = true;
    listMatches(userId).then((list) => { if (alive) setMatches(list); }, () => undefined);
    return () => { alive = false; };
  }, [userId]));
  return matches;
}
