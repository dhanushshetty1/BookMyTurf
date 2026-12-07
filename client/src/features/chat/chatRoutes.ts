// Where each assistant button goes on the website. The app has its own copy for its screens
// (mobile/src/features/chat/chatRoutes.ts). The server only sends a kind and checked ids, never a URL.
import { toIsoDateKey } from '../../utils/formatDate';
import type { ChatCard } from './chatTypes';

const OWNER_VIEWS: Record<string, string> = { today: 'TODAY', board: 'BOARD', venues: 'TURFS', bookings: 'BOOKINGS', offers: 'OFFERS', profile: 'PROFILE' };

/** The page and navigation state for a button, or null for a kind this version does not know. */
export const cardTarget = (card: ChatCard): { to: string; state?: unknown } | null => {
  const p = card.params;
  switch (card.kind) {
    case 'VENUE':
      return { to: `/turfs/${encodeURIComponent(p.turfId)}` };
    case 'SLOTS':
      // The venue page opens on the court and date with the slot picked (or on the court set).
      return {
        to: `/turfs/${encodeURIComponent(p.turfId)}`,
        state: {
          bookingIntent: p.courtSetId
            ? { courtSetId: p.courtSetId }
            : { courtId: p.courtId, selectedDate: toIsoDateKey(p.at), selectedSlotId: p.slotId, bookingType: 'FULL' },
        },
      };
    case 'VENUES': {
      const query = new URLSearchParams();
      if (p.search) query.set('search', p.search);
      if (p.sport) query.set('sport', p.sport);
      const qs = query.toString();
      return { to: `/turfs${qs ? `?${qs}` : ''}` };
    }
    case 'MY_BOOKINGS':
      return { to: '/dashboard', state: p.bookingId ? { openBookingId: p.bookingId } : undefined };
    case 'LIVE_MATCH':
      return { to: `/live/${encodeURIComponent(p.code)}` };
    case 'OWNER_SECTION':
      return { to: '/owner', state: { ownerView: OWNER_VIEWS[p.section] || 'TODAY' } };
    case 'ADMIN_SECTION':
      return { to: '/admin', state: { adminSection: p.section, adminSearch: p.search || '' } };
    default:
      return null;
  }
};
