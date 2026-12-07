/** Shapes the admin API returns (server/src/modules/admin/admin.service.js). */

export type PageResult<T> = { items: T[]; page: number; pageSize: number; total: number; totalPages: number };

export type Role = 'USER' | 'OWNER' | 'ADMIN' | 'SUPER_ADMIN';

export interface AdminOverview {
  date: string;
  attention: { ownerRequests: number; refundsNeedingHelp: number; venuesWithoutSlots: number; suspendedAccounts: number };
  today: { games: number; gameValue: number; bookingsMade: number; newPlayers: number };
  trend: { day: string; bookings: number; amount: number }[];
  totals: {
    players: number; owners: number; admins: number; venues: number; activeVenues: number;
    bookings: number; bookingValue: number; onlinePayments: number; platformFees: number; platformFees30Days: number;
    refunds: number; refundedAmount: number;
  };
}

export interface Account {
  id: string; name: string; email: string; phone?: string | null; role: Role;
  isActive: boolean; deletedAt?: string | null; createdAt: string;
  _count: { turfs: number; bookings: number };
}

export interface RecentBooking {
  id: string; bookingCode?: string | null; bookingStatus: string; paymentStatus: string; totalAmount: number;
  isOffline: boolean; bookingType: string; createdAt: string; guestName?: string | null;
  turf: { id: string; name: string }; court: { name: string };
  slot: { startTimeUTC: string; endTimeUTC: string };
  user?: { id: string; name: string } | null;
}

export interface ActivityEntry {
  id: string; actorName: string; action: string; summary: string; createdAt: string;
  targetType?: string; targetId?: string | null; details?: Record<string, unknown> | null;
}

export interface AccountDetail extends Account {
  emailVerifiedAt?: string | null;
  turfs: { id: string; name: string; status: string; location: string }[];
  bookings: RecentBooking[];
  stats: { confirmedBookings: number; spent: number };
  activity: ActivityEntry[];
}

export interface Venue {
  id: string; name: string; location: string; address?: string | null; contactNumber?: string | null; status: string;
  createdAt: string; images: string[];
  owner: { id: string; name: string; email: string; isActive: boolean };
  _count: { courts: number; bookings: number };
}

export interface VenueDetail {
  id: string; name: string; location: string; address?: string | null; contactNumber?: string | null; googleMapsUrl?: string | null;
  status: string; openingTime?: string | null; closingTime?: string | null; facilities: string[]; images: string[]; createdAt: string;
  owner: { id: string; name: string; email: string; phone?: string | null; isActive: boolean };
  courtSets: { id: string; name: string; type: string }[];
  courts: { id: string; name: string; type: string; status: string; pricePerHour: number; weekendPricePerHour?: number | null; courtSetId?: string | null; lastSlotAt: string | null }[];
  stats: { upcomingGames: number; games30Days: number; value30Days: number };
  bookings: RecentBooking[];
  activity: ActivityEntry[];
}

export interface AdminBooking {
  id: string; bookingCode?: string | null; guestName?: string | null; guestPhone?: string | null;
  bookingStatus: string; paymentStatus: string; totalAmount: number; bookingType: string; isOffline: boolean; createdAt: string;
  turf: { id: string; name: string }; court: { name: string };
  slot: { startTimeUTC: string; endTimeUTC: string };
  user?: { id: string; name: string; email: string; phone?: string | null } | null;
  payment?: { status: string; amount: number; refund?: { status: string; providerRefundId?: string | null } | null } | null;
  bookingGroup?: { id: string; bookingStatus: string; paymentStatus: string } | null;
}

export interface AdminPayment {
  id: string; amount: number; currency: string; platformFee: number; ownerShare: number; status: string; provider: string;
  failureReason?: string | null; createdAt: string; razorpayOrderId: string; razorpayPaymentId?: string | null;
  booking?: { id: string; bookingCode?: string | null; bookingStatus: string; turf: { name: string }; user?: { name: string; email: string } | null } | null;
  bookingGroup?: { id: string; bookingStatus: string; user?: { name: string; email: string } | null; turf?: { name: string } | null; bookings: { bookingCode?: string | null }[] } | null;
  refund?: { id: string; status: string; amountPaise: number; providerRefundId?: string | null; failureReason?: string | null; processedAt?: string | null; attemptCount: number; updatedAt: string } | null;
}

export interface OwnerApplication {
  id: string; name: string; email: string; phone: string; turfName: string; turfLocation: string; message?: string | null;
  status: string; reviewNote?: string | null; inviteExpiresAt?: string | null; invitedAt?: string | null; completedAt?: string | null; createdAt: string;
}

export interface PlatformSetting {
  key: string; label: string; help: string; unit: string; min: number; max: number; step: number;
  value: number; defaultValue: number; isDefault: boolean;
  /** On/off, saved as 1 or 0. */
  toggle?: boolean;
  /** One of a list (e.g. the assistant's model), saved as the index of the choice. */
  choices?: string[];
  /** An app version saved as one number ("1.2.3" is 10203); 0 is off. */
  version?: boolean;
}

/** The Assistant section (super admin): usage, estimated spend, and answers marked not helpful. */
export interface AssistantOverview {
  status: { enabled: boolean; configured: boolean; model: string; messagesPerPersonPerDay: number; dailyBudgetRs: number; usdToInr: number };
  today: { people: number; chats: number; messages: number; answered: number; failed: number; spendRs: number; avgReplySeconds: number | null };
  last7Days: { messages: number; spendRs: number; helpful: number; notHelpful: number };
  notHelpful: { id: string; at: string; role: string; question: string; answer: string; lookups: string[] }[];
}
