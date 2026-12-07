import { enqueueEmailNotification } from './email-outbox.repo.js';
import { enqueueBookingPushes } from './push-outbox.repo.js';

const toEmailBooking = (booking) => ({
  bookingCode: booking.bookingCode,
  courtName: booking.court?.name,
  startAt: booking.slot?.startTimeUTC,
  endAt: booking.slot?.endTimeUTC,
});

/**
 * Queue the email for a booking event, and the push notifications that go with it (see
 * push-messages.js for which events push, and to whom). `cancelledBy` decides whether a
 * cancellation is news to the player.
 */
export const enqueueBookingEmail = async (tx, { eventKey, type, bookings, user, recipient, amount, bookingConfirmed, reason, cancelledBy }) => {
  const first = bookings[0];
  await enqueueBookingPushes(tx, { eventKey, type, bookings, amount, bookingConfirmed, cancelledBy });
  return enqueueEmailNotification(tx, {
    eventKey,
    recipient: recipient || user?.email || first?.guestEmail,
    type,
    payload: {
      name: user?.name || first?.guestName,
      turfName: first?.turf?.name,
      bookings: bookings.map(toEmailBooking),
      amount: amount ?? bookings.reduce((sum, booking) => sum + Number(booking.totalAmount || 0), 0),
      ...(bookingConfirmed === undefined ? {} : { bookingConfirmed }),
      ...(reason ? { reason: String(reason).slice(0, 300) } : {}),
    },
  });
};

