// Venues, courts and slots as the server sends them (server/prisma/schema.prisma: Turf, Court,
// Slot). Fields a given endpoint leaves out are optional; dates arrive as ISO strings.
import type { CourtSet } from '../utils/courtSets';
import type { OfferHeadline, SlotOffer } from '../services/offerService';

export type { CourtSet };

export type CourtType = 'TENNIS' | 'CRICKET' | 'FOOTBALL' | 'PICKLEBALL' | 'BADMINTON';
export type VenueStatus = 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE';
export type SlotStatus = 'AVAILABLE' | 'PARTIALLY_BOOKED' | 'BOOKED' | 'BLOCKED';
export type BookingType = 'FULL' | 'HALF';

export interface Slot {
  id: string;
  courtId?: string;
  startTimeUTC: string;
  endTimeUTC: string;
  status: SlotStatus;
  price?: number | null;
  blockReason?: string | null;
  /** A happy-hours price for this slot (player screens only). */
  offer?: SlotOffer | null;
}

export interface Court {
  id: string;
  turfId?: string;
  name: string;
  type: CourtType;
  pricePerHour: number;
  weekendPricePerHour?: number | null;
  allowHalfCourtBooking?: boolean;
  halfCourtPricePerHour?: number | null;
  halfCourtWeekendPricePerHour?: number | null;
  images?: string[];
  status: VenueStatus;
  courtSetId?: string | null;
  sharedCourtGroupId?: string | null;
  slots?: Slot[];
  /** Venue list only: bookable slots this week and left today. */
  openSlotCount?: number;
  openSlotsToday?: number;
}

export interface Turf {
  id: string;
  ownerId?: string;
  name: string;
  location: string;
  openingTime?: string | null;
  closingTime?: string | null;
  contactNumber?: string | null;
  address?: string | null;
  facilities?: string[];
  googleMapsUrl?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  images?: string[];
  status: VenueStatus;
  createdAt?: string;
  courts?: Court[];
  courtSets?: CourtSet[];
  /** Short lines about the venue's offers (venue list only). */
  offers?: OfferHeadline[];
}

/** What the owner sends to create or change a venue, court or slots, when not a file upload. */
export type JsonBody = Record<string, unknown>;
