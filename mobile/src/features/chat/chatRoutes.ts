// Where each assistant button goes in the app. The website has its own copy for its pages
// (client/src/features/chat/chatRoutes.ts). The server only sends a kind and checked ids, never a URL.
import type { Href } from 'expo-router';
import type { ChatCard } from './chatTypes';

/** Changes on every tap, so a screen that is already open applies the same button again. */
const tap = () => String(Date.now());

/** The screen for a button, or null for a kind this version of the app does not know. */
export const cardHref = (card: ChatCard): Href | null => {
  const p = card.params;
  switch (card.kind) {
    case 'VENUE':
      return { pathname: '/turf/[id]', params: { id: p.turfId } };
    case 'SLOTS':
      // The booking screen opens on the slot, already picked (or on the court set).
      return {
        pathname: '/turf/[id]/book',
        params: {
          id: p.turfId,
          ...(p.slotId ? { slotId: p.slotId } : {}),
          ...(p.courtId ? { courtId: p.courtId } : {}),
          ...(p.courtSetId ? { courtSetId: p.courtSetId } : {}),
        },
      };
    case 'VENUES':
      return { pathname: '/turfs', params: { ...(p.search ? { search: p.search } : {}), ...(p.sport ? { sport: p.sport } : {}) } };
    case 'MY_BOOKINGS':
      return { pathname: '/account', params: p.bookingId ? { booking: p.bookingId, n: tap() } : {} };
    case 'LIVE_MATCH':
      return { pathname: '/watch/[code]', params: { code: p.code } };
    case 'OWNER_SECTION':
      if (p.section === 'profile') return '/owner/profile';
      if (p.section === 'board') return '/owner/board';
      return { pathname: '/owner', params: { section: p.section, n: tap() } };
    case 'ADMIN_SECTION':
      return { pathname: '/admin', params: { section: p.section, ...(p.search ? { search: p.search } : {}), n: tap() } };
    default:
      return null;
  }
};
