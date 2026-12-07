import type { CourtSurface } from '../utils/courtSets';
import type { OwnerApplicationView } from '../utils/ownerApplication';
import api, { sendMultipart, type MultipartValue } from './api';
import type { OwnerDay } from '../utils/dayBoard';

export const authService = {
  login: async (credentials: { email: string; password: string }) => (await api.post('/auth/login', credentials)).data,
  register: async (userData: { name: string; email: string; password: string; phone: string }) => (await api.post('/auth/register', userData)).data,
  verifyEmail: async (data: { email: string; code: string }) => (await api.post('/auth/verify-email', data)).data,
  resendEmailVerification: async (email: string) => (await api.post('/auth/resend-verification', { email })).data,
  /** Phone sign-in: text a code, check it (`session`, or `signupProof` for a new number), finish sign-up. */
  requestPhoneCode: async (phone: string) => (await api.post('/auth/phone/request', { phone })).data,
  verifyPhoneCode: async (phone: string, code: string) => (await api.post('/auth/phone/verify', { phone, code })).data as { session?: any; signupProof?: string },
  completePhoneSignup: async (data: { signupProof: string; name: string; email: string }) => (await api.post('/auth/phone/signup', data)).data,
  getProfile: async () => (await api.get('/auth/profile')).data,
  /** The player's own name and phone; returns the updated profile. */
  updateProfile: async (data: { name?: string; phone?: string }) => (await api.patch('/auth/profile', data)).data,
  /** Returns a fresh token for this device: the server signs every other device out. */
  changePassword: async (data: { currentPassword: string; newPassword: string }): Promise<{ message: string; token: string }> => (await api.post('/auth/change-password', data)).data,
  /** Forgot password: emails a code. Same answer whether or not the email has an account. */
  requestPasswordReset: async (email: string): Promise<{ message: string; resendInSeconds: number }> => (await api.post('/auth/forgot-password', { email })).data,
  /** Forgot password: the emailed code and a new password. Returns a signed-in session. */
  resetPassword: async (data: { email: string; code: string; newPassword: string }) => (await api.post('/auth/reset-password', data)).data,
  /** Permanently deletes the player's account (needs their password). */
  deleteAccount: async (password: string) => (await api.delete('/auth/account', { data: { password } })).data,
  /** Push notifications: save this phone's token for the signed-in account. */
  savePushToken: async (token: string, platform: 'ios' | 'android') => (await api.post('/auth/push-token', { token, platform })).data,
  /** Sign-out: stop pushes to this phone (no login needed). */
  removePushToken: async (token: string) => (await api.post('/auth/push-token/remove', { token })).data,
};

/** One game on the owner's Today view (a multi-slot booking is one game). */
export type OwnerTodayGame = {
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
};

/** What the venue sees after checking in a pass. */
export type CheckInResult = {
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
};

/** The free times a booking can move to on one day, or why it can't move. */
export type RescheduleOptions = {
  canMove: boolean;
  reason?: string;
  price: number;
  movesLeft: number;
  slots: { slotId: string; courtId: string; courtName: string; startTimeUTC: string; endTimeUTC: string }[];
};

/**
 * The owner dashboard's Today view. Walk-in and online bookings count together; money is
 * counted by game date, confirmed bookings only. `week` is the last 7 days including today.
 */
export type OwnerOverview = {
  date: string;
  today: { games: number; revenue: number };
  week: { games: number; revenue: number };
  schedule: OwnerTodayGame[];
};

export const bookingService = {
  getMyBookings: async () => (await api.get('/bookings/mybookings')).data,
  /**
   * The player's bookings, paged: upcoming ones, the latest past ones and `played`; with
   * `before` (an earlier page's `pastCursor`) only the next page of past ones.
   */
  getMine: async (before?: string | null): Promise<{ bookings: any[]; pastCursor: string | null; played?: number }> =>
    (await api.get('/bookings/mine', { params: before ? { before } : {} })).data,
  /**
   * Bookings at the owner's turfs: the recent ones, or with `before` a page of older ones.
   * `olderCursor` (from the X-Older-Cursor header) loads the next older page; null when none.
   */
  getOwnerBookings: async (before?: string | null): Promise<{ bookings: any[]; olderCursor: string | null }> => {
    const res = await api.get('/bookings/owner', { params: before ? { before } : {} });
    return { bookings: res.data, olderCursor: res.headers['x-older-cursor'] || null };
  },
  /** The owner dashboard's Today view. */
  getOwnerOverview: async (): Promise<OwnerOverview> => (await api.get('/bookings/owner/overview')).data,
  /** The day board: every court's slots and bookings on one India day (YYYY-MM-DD). */
  getOwnerDay: async (date: string): Promise<OwnerDay> => (await api.get('/bookings/owner/day', { params: { date } })).data,
  /** Owners and admins: confirm or cancel a booking at their turf; `reason` tells the player why it was called off. */
  updateBookingStatus: async (bookingId: string, status: string, reason?: string) =>
    (await api.patch(`/bookings/${bookingId}/status`, reason ? { status, reason } : { status })).data,
  /** Owners: check in the pass a player shows (the scanned QR or the typed code). */
  /** `early` lets the player in before check-in opens (on the day of the game). */
  checkIn: async (code: string, early = false): Promise<CheckInResult> => (await api.post('/bookings/owner/check-in', early ? { code, early } : { code })).data,
  /** Takes back a check-in (the wrong pass was scanned). */
  undoCheckIn: async (code: string): Promise<{ code: string; undone: number }> => (await api.post('/bookings/owner/check-in/undo', { code })).data,
  /** Players: whether their open pass has been checked in yet. */
  checkInStatus: async (bookingId: string): Promise<{ checkedInAt: string | null }> => (await api.get(`/bookings/${bookingId}/check-in`)).data,
  /** Players: the free times (same venue, sport and price) a booking can move to on `date` (India date). */
  rescheduleOptions: async (bookingId: string, date: string): Promise<RescheduleOptions> =>
    (await api.get(`/bookings/${bookingId}/reschedule-options`, { params: { date } })).data,
  /** Players: move a booking to another time; returns the moved booking. */
  reschedule: async (bookingId: string, slotId: string) => (await api.post(`/bookings/${bookingId}/reschedule`, { slotId })).data,
  /** Players: cancel their own booking (the whole booking when it has several slots). */
  cancelMyBooking: async (bookingId: string) => (await api.post(`/bookings/${bookingId}/cancel`)).data,
  createOfflineBooking: async (data: { turfId: string; courtId: string; slotId: string; guestName: string; guestPhone: string; guestEmail?: string; bookingType?: 'FULL' | 'HALF' }) =>
    (await api.post('/bookings/offline', data)).data,
};

/** A specific court and slot, or "any court" of a court set at a start time (the server picks a free one). */
export type BookingOrderItem =
  | { courtId: string; slotId: string; bookingType: 'FULL' | 'HALF' }
  | { courtSetId: string; startTimeUTC: string };

export type CreatePaymentOrderPayload = {
  turfId: string;
  items: BookingOrderItem[];
  /** A coupon code the player applied (the best automatic offer applies either way). */
  code?: string;
};

export type VerifyPaymentPayload = {
  bookingGroupId: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

export const paymentService = {
  createOrder: async (payload: CreatePaymentOrderPayload) => (await api.post('/payments/create-order', payload)).data,
  verifyPayment: async (payload: VerifyPaymentPayload) => (await api.post('/payments/verify', payload)).data,
  cancelPayment: async (bookingGroupId: string, reason?: string) => (await api.post('/payments/cancel', { bookingGroupId, reason })).data,
};

type Fields = Record<string, MultipartValue>;

export const turfService = {
  getAllTurfs: async () => (await api.get('/turfs')).data,
  getTurfById: async (id: string) => (await api.get(`/turfs/${id}`)).data,
  /** One India day of the turf's slot statuses (a few KB), for keeping the booking screen fresh. */
  getAvailability: async (id: string, date: string) => (await api.get(`/turfs/${id}/availability`, { params: { date } })).data,
  getMyTurfs: async () => (await api.get('/turfs/my-turfs')).data,
  createTurf: (fields: Fields) => sendMultipart('POST', '/turfs', fields),
  updateTurf: (id: string, fields: Fields) => sendMultipart('PUT', `/turfs/${id}`, fields),
  addCourtMultipart: (turfId: string, fields: Fields) => sendMultipart('POST', `/turfs/${turfId}/courts`, fields),
  updateCourtMultipart: (courtId: string, fields: Fields) => sendMultipart('PUT', `/turfs/courts/${courtId}`, fields),
  addCourt: async (turfId: string, courtData: any) => (await api.post(`/turfs/${turfId}/courts`, courtData)).data,
  updateCourt: async (courtId: string, courtData: any) => (await api.put(`/turfs/courts/${courtId}`, courtData)).data,
  deleteCourt: async (courtId: string) => (await api.delete(`/turfs/courts/${courtId}`)).data,
  toggleCourtStatus: async (courtId: string, status: string) => (await api.put(`/turfs/courts/${courtId}`, { status })).data,
  bulkAddSlots: async (courtId: string, payload: any) => (await api.post(`/turfs/courts/${courtId}/slots/bulk`, payload)).data,
  setHolidayMode: async (courtId: string, date: string) => (await api.post(`/turfs/courts/${courtId}/holiday`, { date })).data,
  toggleSlotStatus: async (slotId: string, status: string) => (await api.patch(`/turfs/slots/${slotId}`, { status })).data,

  // Court sets: many identical tennis / pickleball / badminton courts managed together.
  createCourtSet: async (turfId: string, data: CourtSetInput & { courtCount: number }) => (await api.post(`/turfs/${turfId}/court-sets`, data)).data,
  updateCourtSet: async (setId: string, data: Partial<CourtSetInput>) => (await api.put(`/turfs/court-sets/${setId}`, data)).data,
  deleteCourtSet: async (setId: string) => (await api.delete(`/turfs/court-sets/${setId}`)).data,
  addCourtsToSet: async (setId: string, count: number) => (await api.post(`/turfs/court-sets/${setId}/courts`, { count })).data,
  bulkAddSetSlots: async (setId: string, payload: any) => (await api.post(`/turfs/court-sets/${setId}/slots/bulk`, payload)).data,
  setSetHoliday: async (setId: string, date: string, courtIds?: string[]) => (await api.post(`/turfs/court-sets/${setId}/holiday`, { date, ...(courtIds?.length ? { courtIds } : {}) })).data,
};

export type CourtSetInput = {
  name: string;
  type: 'TENNIS' | 'PICKLEBALL' | 'BADMINTON';
  surface: CourtSurface | null;
  isIndoor: boolean;
  pricePerHour: number;
  weekendPricePerHour: number | null;
};

export const ownerOnboardingService = {
  apply: async (application: { name: string; email: string; phone: string; turfName: string; turfLocation: string; message?: string }) =>
    (await api.post('/owner-onboarding/applications', application)).data,
  invitationDetails: async (token: string) => (await api.get(`/owner-onboarding/invitations/${encodeURIComponent(token)}`)).data,
  completeRegistration: async (token: string, password?: string) => (await api.post('/owner-onboarding/invitations/complete', { token, password })).data,
  /** Where an application stands (the id came back when it was sent). */
  status: async (id: string): Promise<OwnerApplicationView> => (await api.get(`/owner-onboarding/applications/${encodeURIComponent(id)}`)).data,
};

/** The admin dashboard API (same as the website). Lists take search/status/role/page/pageSize; changes are super admin only, except cancelling a booking. */
export const adminService = {
  overview: async () => (await api.get('/admin/overview')).data,
  assistant: async () => (await api.get('/admin/assistant')).data,
  accounts: async (params: Record<string, string>) => (await api.get('/admin/accounts', { params })).data,
  account: async (id: string) => (await api.get(`/admin/accounts/${id}`)).data,
  turfs: async (params: Record<string, string>) => (await api.get('/admin/turfs', { params })).data,
  turf: async (id: string) => (await api.get(`/admin/turfs/${id}`)).data,
  bookings: async (params: Record<string, string>) => (await api.get('/admin/bookings', { params })).data,
  payments: async (params: Record<string, string>) => (await api.get('/admin/payments', { params })).data,
  activity: async (params: Record<string, string>) => (await api.get('/admin/activity', { params })).data,
  ownerApplications: async (params: Record<string, string>) => (await api.get('/admin/owner-applications', { params })).data,
  settings: async () => (await api.get('/admin/settings')).data,
  inviteOwnerApplicant: async (id: string) => (await api.post(`/admin/owner-applications/${id}/invite`)).data,
  rejectOwnerApplicant: async (id: string, reviewNote?: string) => (await api.post(`/admin/owner-applications/${id}/reject`, { reviewNote })).data,
  createAdmin: async (data: { name: string; email: string; password: string; phone?: string }) => (await api.post('/admin/admins', data)).data,
  createOwner: async (data: { name: string; email: string; password: string; phone?: string }) => (await api.post('/admin/owners', data)).data,
  setAccountStatus: async (id: string, isActive: boolean) => (await api.patch(`/admin/accounts/${id}/status`, { isActive })).data,
  changeRole: async (id: string, role: 'USER' | 'OWNER' | 'ADMIN') => (await api.patch(`/admin/accounts/${id}/role`, { role })).data,
  resetPassword: async (id: string): Promise<{ email: string; temporaryPassword: string }> => (await api.post(`/admin/accounts/${id}/reset-password`)).data,
  sendResetCode: async (id: string): Promise<{ email: string }> => (await api.post(`/admin/accounts/${id}/send-reset-code`)).data,
  signOutEverywhere: async (id: string): Promise<{ email: string }> => (await api.post(`/admin/accounts/${id}/sign-out`)).data,
  deleteAccount: async (id: string) => (await api.delete(`/admin/accounts/${id}`)).data,
  cancelBooking: async (id: string) => (await api.post(`/admin/bookings/${id}/cancel`)).data,
  setTurfStatus: async (id: string, status: 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE') => (await api.patch(`/admin/turfs/${id}/status`, { status })).data,
  setCourtStatus: async (id: string, status: 'ACTIVE' | 'INACTIVE') => (await api.patch(`/admin/courts/${id}/status`, { status })).data,
  recheckRefund: async (id: string) => (await api.post(`/admin/refunds/${id}/recheck`)).data,
  settleRefund: async (id: string, note: string) => (await api.post(`/admin/refunds/${id}/settle`, { note })).data,
  updateSettings: async (values: Record<string, number | null>) => (await api.patch('/admin/settings', { values })).data,
};

