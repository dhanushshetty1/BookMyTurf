import { useEffect, useState, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { bookingService, turfService } from '../services';
import { store } from '../store';
import { venueCover } from '../utils/imageUrl';
import { createResource, type Resource, type ResourceState } from './resource';

// The app's cached server data. Screens show the last copy at once (kept on the phone for
// the turf list and your bookings) and refresh it in the background.

/** All venues: Home and Turfs share one copy and one request. */
export const turfsResource = createResource<any[]>('turfarena:cache:turfs', () => turfService.getAllTurfs(), { storage: AsyncStorage });

/** The player's bookings as cached: upcoming ones and the latest past ones (older ones load on demand). */
export interface MyBookings {
  bookings: any[];
  /** Asks for older past games; null when there are none. */
  pastCursor: string | null;
  /** Games played in total (counted by the server, beyond the loaded page). */
  played?: number;
}

const bookingsKey = (userId: string) => `turfarena:cache:my-bookings:${userId}`;
/** The key an earlier version cached a plain list under; cleared on sign-out. */
const legacyBookingsKey = (userId: string) => `turfarena:cache:bookings:${userId}`;

const bookingsByUser = new Map<string, Resource<MyBookings>>();
/** The signed-in player's bookings, kept on the phone per account. */
export const bookingsResource = (userId: string) => {
  let resource = bookingsByUser.get(userId);
  if (!resource) {
    resource = createResource<MyBookings>(bookingsKey(userId), () => bookingService.getMine(), { storage: AsyncStorage, maxAgeMs: 15_000 });
    bookingsByUser.set(userId, resource);
  }
  return resource;
};

/** The bookings saved on this phone, without asking the server (passes while TurfArena can't be reached). */
export async function savedBookings(userId: string): Promise<any[]> {
  const live = bookingsResource(userId).getState().data;
  if (live) return live.bookings;
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(bookingsKey(userId))) || 'null');
    return Array.isArray(saved?.data?.bookings) ? saved.data.bookings : [];
  } catch {
    return [];
  }
}

/**
 * Older past games for the Bookings tab, a page at a time after the cached first page
 * (`firstCursor`). Starts over when the first page moves on (new games ended).
 */
export function useOlderBookings(firstCursor: string | null | undefined) {
  const fresh = { basedOn: firstCursor, items: [] as any[], cursor: firstCursor ?? null, loading: false, failed: false };
  const [state, setState] = useState(fresh);
  const current = state.basedOn === firstCursor ? state : fresh;
  const loadMore = async () => {
    if (!current.cursor || current.loading) return;
    setState({ ...current, loading: true, failed: false });
    try {
      const page = await bookingService.getMine(current.cursor);
      setState({ basedOn: firstCursor, items: [...current.items, ...page.bookings], cursor: page.pastCursor, loading: false, failed: false });
    } catch {
      setState({ ...current, loading: false, failed: true });
    }
  };
  return { items: current.items, hasMore: Boolean(current.cursor), loading: current.loading, failed: current.failed, loadMore };
}

const turfsById = new Map<string, Resource<any>>();
/** One turf with all its courts and slots, kept in memory (slots change often). */
export const turfResource = (id: string) => {
  let resource = turfsById.get(id);
  if (!resource) {
    resource = createResource<any>(`turf:${id}`, () => turfService.getTurfById(id), { maxAgeMs: 15_000 });
    turfsById.set(id, resource);
  }
  return resource;
};

/**
 * Start loading a turf (and its cover photo) as soon as a finger touches its card, so the
 * page is usually ready when it opens. Cheap to call repeatedly.
 */
export const prefetchTurf = (turf: { id: string } & Parameters<typeof venueCover>[0]) => {
  void turfResource(turf.id).ensureFresh();
  const cover = venueCover(turf);
  if (cover) Image.prefetch(cover).catch(() => false);
};

// Signing out (or switching accounts) forgets the previous player's bookings on this phone.
let signedInAs = store.getState().auth.user?.id ?? null;
store.subscribe(() => {
  const next = store.getState().auth.user?.id ?? null;
  if (next === signedInAs) return;
  if (signedInAs) {
    void bookingsByUser.get(signedInAs)?.clear();
    bookingsByUser.delete(signedInAs);
    AsyncStorage.multiRemove([bookingsKey(signedInAs), legacyBookingsKey(signedInAs)]).catch(() => undefined);
  }
  signedInAs = next;
});

const EMPTY: ResourceState<never> = { data: undefined, fetchedAt: undefined, loading: false, error: undefined };
const noop = () => () => undefined;

/**
 * A resource's state for a screen; refreshes it when the screen mounts if it is stale
 * (`fetch: false` only reads what is already here). `null` (e.g. bookings while signed out)
 * gives an empty state.
 */
export function useResource<T>(resource: Resource<T> | null, { fetch = true }: { fetch?: boolean } = {}): ResourceState<T> & { refresh: () => Promise<void> } {
  const state = useSyncExternalStore(resource?.subscribe ?? noop, resource?.getState ?? (() => EMPTY), resource?.getState ?? (() => EMPTY));
  useEffect(() => { if (fetch) void resource?.ensureFresh(); }, [resource, fetch]);
  return { ...state, refresh: resource?.refresh ?? (async () => undefined) };
}
