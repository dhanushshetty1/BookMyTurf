import prisma from '../../core/config/db.js';
import { cancelPendingBooking } from './booking.repo.js';

export const processExpiredPendingBookings = async (now = new Date()) => {
  const expired = await prisma.booking.findMany({
    where: { bookingStatus: 'PENDING', expiresAt: { lte: now } },
    select: { id: true },
    orderBy: { expiresAt: 'asc' },
    take: 100
  });
  for (const booking of expired) {
    await cancelPendingBooking(booking.id, 'Payment hold expired');
  }
  return expired.length;
};
