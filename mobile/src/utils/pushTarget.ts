// Where a tapped push notification from the server goes. Only known screens: a push can never
// send the app somewhere else. Pure, so it is tested in node.

export type PushTarget =
  | { kind: 'bookings' }
  | { kind: 'owner'; section: string; code?: string };

const OWNER_SECTIONS = new Set(['today', 'bookings', 'venues', 'offers']);

export function pushTarget(data: unknown): PushTarget | null {
  if (!data || typeof data !== 'object') return null;
  const { path, params } = data as { path?: unknown; params?: Record<string, unknown> };
  if (path === '/account') return { kind: 'bookings' };
  if (path === '/owner') {
    const section = typeof params?.section === 'string' && OWNER_SECTIONS.has(params.section) ? params.section : 'today';
    const code = typeof params?.code === 'string' && /^[A-Za-z0-9-]{1,20}$/.test(params.code) ? params.code : undefined;
    return code ? { kind: 'owner', section, code } : { kind: 'owner', section };
  }
  return null;
}
