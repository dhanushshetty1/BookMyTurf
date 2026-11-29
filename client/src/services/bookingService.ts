import api from './api';

/** A booking as the owner's bookings list shows it. */
export interface OwnerBooking {
  id: string;
  bookingCode?: string | null;
  bookingGroupId?: string | null;
  bookingStatus: string;
  bookingType: string;
  totalAmount: number;
  isOffline: boolean;
  guestName?: string | null;
  guestPhone?: string | null;
  turf?: { id: string; name: string; location?: string | null } | null;
  court?: { id: string; name: string; type?: string | null } | null;
  slot: { id: string; startTimeUTC: string; endTimeUTC: string; status?: string };
  user?: { name: string; email?: string | null; phone?: string | null } | null;
}

/** One game on the owner's Today view (a multi-slot booking is one game). */
export interface OwnerTodayGame {
  id: string;
  bookingCode?: string | null;
  customerName: string;
  isOffline: boolean;
  bookingType: string;
  turfName?: string | null;
  courts: string[];
  startTimeUTC: string;
  endTimeUTC: string;
  totalAmount: number;
  slotCount: number;
}

/**
 * The owner dashboard's Today view. Walk-in and online bookings count together; money is
 * counted by game date, confirmed bookings only. `week` is the last 7 days including today.
 */
export interface OwnerOverview {
  date: string;
  today: { games: number; revenue: number };
  week: { games: number; revenue: number };
  schedule: OwnerTodayGame[];
}

export const bookingService = {
  getMyBookings: async () => {
    const response = await api.get('/bookings/mybookings');
    return response.data;
  },

  /**
   * Bookings at the owner's turfs: the recent ones, or with `before` a page of older ones.
   * `olderCursor` (from the X-Older-Cursor header) loads the next older page; null when none.
   */
  getOwnerBookings: async (before?: string | null): Promise<{ bookings: OwnerBooking[]; olderCursor: string | null }> => {
    const response = await api.get('/bookings/owner', { params: before ? { before } : {} });
    return { bookings: response.data, olderCursor: response.headers['x-older-cursor'] || null };
  },

  /** The owner dashboard's Today view. */
  getOwnerOverview: async (): Promise<OwnerOverview> => (await api.get('/bookings/owner/overview')).data,

  /** Owners and admins: confirm or cancel a booking at their turf. */
  updateBookingStatus: async (bookingId: string, status: string) => {
    const response = await api.patch(`/bookings/${bookingId}/status`, { status });
    return response.data;
  },

  /** Players: cancel their own booking (the whole booking when it has several slots). */
  cancelMyBooking: async (bookingId: string) => {
    const response = await api.post(`/bookings/${bookingId}/cancel`);
    return response.data;
  },

  createOfflineBooking: async (data: { turfId: string; courtId: string; slotId: string; guestName: string; guestPhone: string; guestEmail?: string; bookingType?: 'FULL' | 'HALF' }) => {
    const response = await api.post('/bookings/offline', data);
    return response.data;
  }
};
