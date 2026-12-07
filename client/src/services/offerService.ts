import api from './api';
import type { BookingOrderItem } from './paymentService';

/** Shapes the offers API returns (server/src/modules/offer/offer.service.js). */

export type OfferKind = 'COUPON' | 'LOYALTY' | 'NEW_PLAYER' | 'HAPPY_HOURS' | 'LONG_BOOKING';
export type OfferStatus = 'ACTIVE' | 'SCHEDULED' | 'PAUSED' | 'BLOCKED' | 'EXPIRED' | 'USED_UP' | 'ENDED';
export type Sport = 'CRICKET' | 'FOOTBALL' | 'TENNIS' | 'PICKLEBALL' | 'BADMINTON';

/** What the offer forms send. */
export interface OfferInput {
  kind: OfferKind;
  title: string;
  turfId: string | null;
  code: string | null;
  showCode: boolean;
  discountType: 'FLAT' | 'PERCENT';
  discountValue: number;
  maxDiscount: number | null;
  minAmount: number | null;
  everyN: number | null;
  firstN: number | null;
  daysOfWeek: number[];
  startMinute: number | null;
  endMinute: number | null;
  minHours: number | null;
  sports: Sport[];
  startsAt: string | null;
  endsAt: string | null;
  totalLimit: number | null;
  perPlayerLimit: number | null;
  isActive: boolean;
}

/** An offer as the owner and admin dashboards show it. */
export interface Offer extends OfferInput {
  id: string;
  fundedBy: 'PLATFORM' | 'OWNER';
  blockedByAdmin: boolean;
  endedAt: string | null;
  createdAt: string;
  venue: { id: string; name: string } | null;
  owner: { id: string; name: string } | null;
  kindLabel: string;
  summary: string;
  conditions: string[];
  status: OfferStatus;
  uses: number;
  discountGiven: number;
}

/** What owners may offer, per kind (set by the super admin). */
export interface OwnerOfferRule { kind: OfferKind; label: string; help: string; enabled: boolean; maxPercent: number; maxAmount: number }

/** An offer on a venue page (and the platform offers on the home screen). */
export interface VenueOffer {
  id: string;
  kind: OfferKind;
  title: string;
  /** The full line: "20% off (up to Rs 200) Mon–Fri, 6 am to 10 am". */
  summary: string;
  /** A few words: "20% off · Mon–Fri 6–10 am". */
  headline: string;
  conditions: string[];
  code: string | null;
  fromPlatform: boolean;
  /** "Rs 200 off", "20% off (up to Rs 200)". */
  discount?: string;
  /** New-player offers: how many first bookings get it. */
  firstN?: number | null;
  endsAt?: string | null;
}

/** A loyalty reward and the player's progress towards it ("On us" when one unlocks). */
export interface LoyaltyReward extends VenueOffer {
  maxDiscount: number | null;
  /** Played bookings that earn one reward. */
  everyN: number;
  /** Played bookings counted (at the venue, or everywhere for a platform reward). */
  played: number;
  earned: number;
  /** A reward is waiting to be used. */
  unlocked: boolean;
  /** Bars filled on the loyalty card (all of them while a reward waits). */
  inRound: number;
  venue: { id: string; name: string } | null;
}

/** A short line about a venue's offer on the venue cards (sports empty = every sport). */
export interface OfferHeadline { text: string; sports: Sport[] }

/** Happy-hours prices on one slot (`after` null when the discount is for the whole booking). */
export interface SlotOffer {
  id: string;
  label: string;
  /** The line shown once above the slot grid: "Happy hour 3–10 pm · Rs 101 off your booking". */
  note: string;
  FULL: { before: number; after: number | null };
  HALF: { before: number; after: number | null } | null;
}

/** The happy-hours lines for these slots, each once, in slot order. */
export const happyHourNotes = (slots: { offer?: SlotOffer | null }[]) => [
  ...new Set(slots.map((slot) => slot.offer?.note).filter((note): note is string => Boolean(note))),
];

/** The venue's offer lines that fit a court's sport, the best first. */
export const offersForSport = (offers: OfferHeadline[] | undefined, sport?: string | null) => (offers || [])
  .filter((offer) => !offer.sports.length || (sport != null && offer.sports.includes(sport as Sport)));

/** The price of a checkout before paying. */
export interface Quote {
  subtotal: number;
  discount: number;
  total: number;
  applied: { id: string; title: string; summary: string; code: string | null; discount: number; fromPlatform: boolean } | null;
  code: { value: string; ok: boolean; message: string } | null;
  rewards: { title: string; summary: string; toGo: number; progress: string }[];
  refundPolicy: string[];
}

export const offerService = {
  venueOffers: async (turfId: string): Promise<VenueOffer[]> => (await api.get(`/offers/venue/${turfId}`)).data,
  /** Platform offers for every venue (signed in: only ones the player can still get). */
  platformOffers: async (): Promise<VenueOffer[]> => (await api.get('/offers/platform')).data,
  /** The signed-in player's loyalty rewards and progress. */
  myRewards: async (): Promise<LoyaltyReward[]> => (await api.get('/offers/rewards')).data,
  quote: async (payload: { turfId: string; items: BookingOrderItem[]; code?: string }): Promise<Quote> => (await api.post('/offers/quote', payload)).data,

  // Owners
  ownerOffers: async (): Promise<{ offers: Offer[]; venues: { id: string; name: string }[]; rules: OwnerOfferRule[] }> => (await api.get('/offers/owner')).data,
  createOwnerOffer: async (input: OfferInput): Promise<Offer> => (await api.post('/offers/owner', input)).data,
  updateOwnerOffer: async (id: string, input: OfferInput): Promise<Offer> => (await api.put(`/offers/owner/${id}`, input)).data,
  setOwnerOfferStatus: async (id: string, action: 'pause' | 'resume' | 'end'): Promise<Offer> => (await api.post(`/offers/owner/${id}/status`, { action })).data,
};
