import api from './api';
import type { MomentBooking } from '../utils/bookingMoments';
import type { OwnerDay } from '../utils/dayBoard';

/** A booking as the owner's bookings list shows it. */
export interface OwnerBooking {
  id: string;
  bookingCode?: string | null;
  bookingGroupId?: string | null;
  bookingStatus: string;
  bookingType: string;
  totalAmount: number;
  /** This booking's share of an offer discount, and who paid for it. */
  discountAmount?: number;
  discountFundedBy?: 'PLATFORM' | 'OWNER' | null;
  /** Checked in at the gate; who cancelled it and why. */
  checkedInAt?: string | null;
  cancelledBy?: 'PLAYER' | 'VENUE' | 'ADMIN' | 'SYSTEM' | null;
  cancelReason?: string | null;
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
  /** When the pass was checked in at the gate, or null. */
  checkedInAt?: string | null;
}

/** What the venue sees after checking in a pass. */
export interface CheckInResult {
  code: string;
  alreadyCheckedIn: boolean;
  checkedInAt: string;
  name: string;
  turfName: string;
  courts: string[];
  bookingType: 'FULL' | 'HALF';
  isOffline: boolean;
  startTimeUTC: string;
  endTimeUTC: string;
}

/** The free times a booking can be rescheduled to on one day, or why it can't be. */
export interface RescheduleOptions {
  canMove: boolean;
  reason?: string;
  price: number;
  movesLeft: number;
  slots: { slotId: string; courtId: string; courtName: string; startTimeUTC: string; endTimeUTC: string }[];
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

/** What cancelling now would mean for the player. */
export type CancelPreview =
  | { canCancel: true; paid: number; refundPercent: number; refundAmount: number }
  | { canCancel: false; reason: string };

/** A player's booking as /bookings/mybookings sends it (the server's MY_BOOKING_SELECT). */
export type PlayerBooking = MomentBooking & {
  id: string;
  bookingCode: string | null;
  turfId: string;
  courtId: string;
  slotId: string;
  bookingGroupId: string | null;
  bookingStatus: 'PENDING' | 'CONFIRMED' | 'CANCELLED';
  paymentStatus: 'PENDING' | 'SUCCESS' | 'FAILED';
  bookingType: 'FULL' | 'HALF';
  totalAmount: number;
  createdAt: string;
  expiresAt: string | null;
  /** What an offer took off this time. */
  discountAmount: number;
  bookingGroup: { offerTitle?: string | null } | null;
  turf: { id: string; name: string; location: string; googleMapsUrl?: string | null };
  court: { id: string; name: string; type: string };
  slot: { startTimeUTC: string; endTimeUTC: string };
};

export const bookingService = {
  getMyBookings: async (): Promise<PlayerBooking[]> => {
    const response = await api.get<PlayerBooking[]>('/bookings/mybookings');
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
  /** The day board: every court's slots and bookings on one India day (YYYY-MM-DD). */
  getOwnerDay: async (date: string): Promise<OwnerDay> => (await api.get('/bookings/owner/day', { params: { date } })).data,

  /** Owners and admins: confirm or cancel a booking at their turf; `reason` tells the player why it was called off. */
  updateBookingStatus: async (bookingId: string, status: string, reason?: string) => {
    const response = await api.patch(`/bookings/${bookingId}/status`, reason ? { status, reason } : { status });
    return response.data;
  },

  /** Owners: check in the pass a player shows (the scanned QR or the typed code). */
  /** `early` lets the player in before check-in opens (on the day of the game). */
  checkIn: async (code: string, early = false): Promise<CheckInResult> => (await api.post('/bookings/owner/check-in', early ? { code, early } : { code })).data,
  /** Takes back a check-in (the wrong pass was scanned). */
  undoCheckIn: async (code: string): Promise<{ code: string; undone: number }> => (await api.post('/bookings/owner/check-in/undo', { code })).data,

  /** Players: whether their open pass has been checked in yet. */
  checkInStatus: async (bookingId: string): Promise<{ checkedInAt: string | null }> => (await api.get(`/bookings/${bookingId}/check-in`)).data,

  /** Players: the free times (same venue, sport and price) a booking can be rescheduled to on `date` (India date). */
  rescheduleOptions: async (bookingId: string, date: string): Promise<RescheduleOptions> =>
    (await api.get(`/bookings/${bookingId}/reschedule-options`, { params: { date } })).data,

  /** Players: reschedule a booking to another time; returns the moved booking. */
  reschedule: async (bookingId: string, slotId: string): Promise<PlayerBooking> => (await api.post<PlayerBooking>(`/bookings/${bookingId}/reschedule`, { slotId })).data,

  /** Players: whether they can cancel now and how much would come back (by the platform's refund steps). */
  cancelPreview: async (bookingId: string): Promise<CancelPreview> => (await api.get(`/bookings/${bookingId}/cancel-preview`)).data,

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
