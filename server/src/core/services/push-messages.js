// What a booking change says as a push notification, and to whom. Pure functions (tested in
// tests/push-messages.unit.test.js). Money is "Rs", times are India time.
//
// Only news the person did not just see on their own screen is pushed:
// - player: booking confirmed, game called off by the venue or TurfArena, a payment that came
//   in after the slot hold ended, refund sent, refund held up;
// - owner: a new online booking at their venue.
// Not pushed: payment failed and the player's own cancel or move (they are looking at it),
// cancellations of unpaid holds, and walk-ins (the owner made them).

const IST = 'Asia/Kolkata';

const gameTime = (value) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  const day = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: IST }).format(date);
  const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: IST }).format(date).toUpperCase();
  return `${day}, ${time}`;
};

const rupees = (value) => `Rs ${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** "Sat, 12 Dec, 6:00 PM" for the earliest game, plus "(3 slots)" when there are more. */
const when = (bookings) => {
  const sorted = [...bookings].sort((a, b) => new Date(a.slot?.startTimeUTC || 0) - new Date(b.slot?.startTimeUTC || 0));
  const first = gameTime(sorted[0]?.slot?.startTimeUTC);
  return bookings.length > 1 ? `${first} (${bookings.length} slots)` : first;
};

const PLAYER_BOOKINGS = { path: '/account' };

/**
 * The pushes for one booking event: [{ audience: 'player' | 'owner', userId, title, body, data }].
 * `bookings` carry turf, court and slot; `cancelledBy` is the Booking.cancelledBy value.
 */
export const bookingPushes = ({ type, bookings = [], amount, bookingConfirmed, cancelledBy }) => {
  const first = bookings[0];
  if (!first) return [];
  const venue = first.turf?.name || 'the venue';
  const court = first.court?.name;
  const playerId = first.userId || null;
  const pushes = [];
  const player = (title, body) => { if (playerId) pushes.push({ audience: 'player', userId: playerId, title, body, data: PLAYER_BOOKINGS }); };

  switch (type) {
    case 'BOOKING_CONFIRMED':
      player("You're booked", `${venue}${court ? ` · ${court}` : ''} · ${when(bookings)}. Your entry pass is in Bookings.`);
      if (!first.isOffline && first.turf?.ownerId && first.turf.ownerId !== playerId) {
        pushes.push({
          audience: 'owner',
          userId: first.turf.ownerId,
          title: `New booking at ${venue}`,
          body: `${court ? `${court} · ` : ''}${when(bookings)}`,
          data: { path: '/owner', params: { section: 'bookings', ...(first.bookingCode ? { code: first.bookingCode } : {}) } },
        });
      }
      break;
    case 'BOOKING_CANCELLED': {
      // Only paid games: an unpaid hold that is dropped was never the player's game.
      if (first.paymentStatus !== 'SUCCESS' || first.isOffline) break;
      if (cancelledBy === 'VENUE') player('Game called off', `${venue} cancelled your game on ${when(bookings)}. Open Bookings for your refund.`);
      else if (cancelledBy === 'ADMIN') player('Game called off', `TurfArena cancelled your game at ${venue} on ${when(bookings)}. Open Bookings for your refund.`);
      break;
    }
    case 'PAYMENT_SUCCEEDED':
      if (bookingConfirmed === false) player('Payment received, slot not booked', `Your payment for ${venue} came in after the slot hold ended. We are sending it back; see Bookings.`);
      break;
    case 'REFUND_PROCESSED':
      player('Refund sent', `${rupees(amount)} for your game at ${venue} is on its way to your account. Track it in Bookings.`);
      break;
    case 'REFUND_FAILED':
      player('Refund held up', `We hit a problem sending your ${rupees(amount)} refund for ${venue}. We are on it; see Bookings.`);
      break;
    default:
      break;
  }
  return pushes;
};
