import { useCallback, useSyncExternalStore } from 'react';
import { syncerFor } from './liveSync';
import type { LiveState } from './syncer';

const OFF: LiveState = { status: 'off', code: null, message: '' };
const noop = () => undefined;

/** How sharing a match being scored is going: its code, and whether viewers are up to date. */
export function useLiveShare(id: string | undefined): LiveState {
  const syncer = id ? syncerFor(id) : null;
  const subscribe = useCallback((onChange: () => void) => (syncer ? syncer.subscribe(onChange) : noop), [syncer]);
  return useSyncExternalStore(subscribe, () => (syncer ? syncer.getState() : OFF));
}
