import { enqueueEmailNotification } from './email-outbox.repo.js';

const toEmailBooking = (booking) => ({
  bookingCode: booking.bookingCode,
  courtName: booking.court?.name,
  startAt: booking.slot?.startTimeUTC,
  endAt: booking.slot?.endTimeUTC,
});

export const enqueueBookingEmail = async (tx, { eventKey, type, bookings, user, recipient, amount, bookingConfirmed, reason }) => {
  const first = bookings[0];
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

