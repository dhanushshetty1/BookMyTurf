/**
 * Whether TurfArena's server is answering, for "Back soon" (design 27) and "You're offline"
 * (mobile/design/gate-and-account-moments 33). The API client reports requests that got no answer
 * (or 502/503/504); "Back soon" shows when the server is down while the browser is online,
 * "You're offline" when the browser itself has no connection. The app has the
 * same check (mobile/src/lib/appHealth.ts).
 */
import { useSyncExternalStore } from 'react';
import { CONFIG } from '../../config';

export type ServerHealth = 'ok' | 'down' | 'offline';

let health: ServerHealth = 'ok';
const listeners = new Set<() => void>();
const set = (next: ServerHealth) => {
  health = next;
  listeners.forEach((notify) => notify());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const useServerHealth = () => useSyncExternalStore(subscribe, () => health);

async function serverAnswers() {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(`${CONFIG.API_BASE_URL}/system/status`, { cache: 'no-store', signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

let checking: Promise<void> | null = null;
let quietUntil = 0;

/**
 * A request got no answer, or 502/503/504: "You're offline" (design 33) when the browser has no
 * connection, otherwise check whether the server is really down ("Back soon").
 */
export function reportServerTrouble() {
  if (health !== 'ok' || Date.now() < quietUntil) return;
  if (!navigator.onLine) {
    set('offline');
    return;
  }
  checking ??= (async () => {
    if (!(await serverAnswers()) && health === 'ok') set(navigator.onLine ? 'down' : 'offline');
  })().finally(() => { checking = null; });
}

/** Ask again now; closes the screen when the server answers. */
export async function recheckServer() {
  const back = await serverAnswers();
  if (back) set('ok');
  else if (health === 'offline' && navigator.onLine) set('down');
  return back;
}

/** Closed by the person: leave them be for a minute before showing it again. */
export function dismissServerDown() {
  quietUntil = Date.now() + 60_000;
  set('ok');
}

// The browser says when the connection goes and comes back.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { if (health === 'offline') void recheckServer(); });
}
