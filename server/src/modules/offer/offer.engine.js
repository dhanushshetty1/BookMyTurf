// Finding the offer a booking gets, with the counts each offer needs (uses, the player's bookings).
// Used by the checkout transaction (booking.repo.js) and by the price quote (offer.service.js).
import prisma from '../../core/config/db.js';
import { httpError } from '../../core/utils/http-error.js';
import { getPlatformSetting } from '../../core/config/platform-settings.js';
import { DEFAULT_OWNER_RULES, evaluateOffer, OFFER_KIND_KEYS, pickBest } from './offer.rules.js';

/** Typed codes are matched without spaces or case ("weekend 20" → "WEEKEND20"). */
export const normalizeOfferCode = (code) => {
  if (typeof code !== 'string') return null;
  const clean = code.replace(/[\s-]/g, '').toUpperCase();
  return clean || null;
};

/** What owners may offer, per kind (saved rules over the defaults). */
export const getOwnerRules = async (client = prisma) => {
  const rows = await client.ownerOfferRule.findMany();
  const saved = new Map(rows.map((row) => [row.kind, row]));
  return Object.fromEntries(OFFER_KIND_KEYS.map((kind) => {
    const row = saved.get(kind);
    const fallback = DEFAULT_OWNER_RULES[kind];
    return [kind, row ? { enabled: row.enabled, maxPercent: row.maxPercent, maxAmount: row.maxAmount } : { ...fallback }];
  }));
};

const NOT_CANCELLED = { not: 'CANCELLED' };

/** Uses per offer: bookings (not cancelled) that used it, in total and by this player. */
const countUses = async (client, offerIds, userId) => {
  if (!offerIds.length) return { total: new Map(), mine: new Map() };
  const where = { offerId: { in: offerIds }, bookingStatus: NOT_CANCELLED };
  const [total, mine] = await Promise.all([
    client.bookingGroup.groupBy({ by: ['offerId'], where, _count: { _all: true } }),
    userId ? client.bookingGroup.groupBy({ by: ['offerId'], where: { ...where, userId }, _count: { _all: true } }) : [],
  ]);
  const toMap = (rows) => new Map(rows.map((row) => [row.offerId, row._count._all]));
  return { total: toMap(total), mine: toMap(mine) };
};

/**
 * The player's bookings, counted as visits (a multi-slot checkout is one visit): active ones on the
 * platform and at this venue (for new-player offers), and played ones on the platform and at this
 * venue (for loyalty rewards).
 */
const countVisits = async (client, userId, turfId, now) => {
  if (!userId) return { all: 0, here: 0, playedAll: 0, playedHere: 0 };
  const [row] = await client.$queryRaw`
    SELECT
      COUNT(DISTINCT COALESCE(b."bookingGroupId", b.id)) FILTER (WHERE b."bookingStatus" IN ('PENDING', 'CONFIRMED'))::int AS "all",
      COUNT(DISTINCT COALESCE(b."bookingGroupId", b.id)) FILTER (WHERE b."bookingStatus" IN ('PENDING', 'CONFIRMED') AND b."turfId" = ${turfId})::int AS "here",
      COUNT(DISTINCT COALESCE(b."bookingGroupId", b.id)) FILTER (WHERE b."bookingStatus" = 'CONFIRMED' AND s."startTimeUTC" < ${now})::int AS "playedAll",
      COUNT(DISTINCT COALESCE(b."bookingGroupId", b.id)) FILTER (WHERE b."bookingStatus" = 'CONFIRMED' AND b."turfId" = ${turfId} AND s."startTimeUTC" < ${now})::int AS "playedHere"
    FROM "Booking" b
    JOIN "Slot" s ON s.id = b."slotId"
    WHERE b."userId" = ${userId} AND b."isOffline" = false
  `;
  return row || { all: 0, here: 0, playedAll: 0, playedHere: 0 };
};

const statsFor = (offer, uses, visits) => ({
  totalUses: uses.total.get(offer.id) || 0,
  playerUses: uses.mine.get(offer.id) || 0,
  // A venue's offer counts bookings at that venue; an offer for every venue counts them all.
  playerVisits: offer.turfId ? visits.here : visits.all,
  playedVisits: offer.turfId ? visits.playedHere : visits.playedAll,
});

/**
 * The offers (for every venue) this player can still get: not past their per-player limit, and
 * new-player offers only while they are new. Venue-specific checks wait for the checkout quote.
 */
export const offersStillOpen = async (userId, offers, now = new Date(), client = prisma) => {
  if (!offers.length) return offers;
  const [uses, visits] = await Promise.all([
    countUses(client, offers.map((offer) => offer.id), userId),
    countVisits(client, userId, null, now),
  ]);
  return offers.filter((offer) => {
    const stats = statsFor(offer, uses, visits);
    if (offer.perPlayerLimit && stats.playerUses >= offer.perPlayerLimit) return false;
    if (offer.kind === 'NEW_PLAYER' && (stats.playerVisits >= offer.firstN || stats.playerUses >= offer.firstN)) return false;
    return true;
  });
};

/**
 * Loyalty rewards for one player: for each loyalty offer, how many played bookings count towards
 * it, how many of the current round are done, and whether a reward is waiting (earned and not
 * used yet). Venue offers count bookings at that venue, platform ones count every venue.
 */
export const loyaltyProgress = async (userId, offers, now = new Date(), client = prisma) => {
  if (!userId || !offers.length) return [];
  const turfIds = [...new Set(offers.map((offer) => offer.turfId))];
  const [uses, ...visits] = await Promise.all([
    countUses(client, offers.map((offer) => offer.id), userId),
    ...turfIds.map((turfId) => countVisits(client, userId, turfId, now)),
  ]);
  const visitsByTurf = new Map(turfIds.map((turfId, i) => [turfId, visits[i]]));
  return offers.map((offer) => {
    const stats = statsFor(offer, uses, visitsByTurf.get(offer.turfId));
    const earned = Math.floor(stats.playedVisits / offer.everyN);
    const unlocked = earned > stats.playerUses;
    return {
      offer,
      played: stats.playedVisits,
      earned,
      unlocked,
      // The bars on the loyalty card: a full row while a reward waits.
      inRound: unlocked ? offer.everyN : stats.playedVisits % offer.everyN,
    };
  });
};

/** Offers that could apply at this venue now: automatic ones, plus the coupon with the typed code. */
const candidateOffers = (client, turfId, code, now) => client.offer.findMany({
  where: {
    isActive: true,
    blockedByAdmin: false,
    endedAt: null,
    OR: [{ turfId }, { turfId: null }],
    AND: [
      { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
      { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      { OR: [{ kind: { not: 'COUPON' } }, ...(code ? [{ code }] : [])] },
    ],
  },
});

/**
 * Every offer that could apply to this booking with its result, the best one, and (when a code was
 * typed) what happened to the code. cart: { turfId, subtotal, items: [{ amount, sport, startsAt, endsAt }] }.
 */
export const findOffers = async (client, { userId, cart, code = null, now = new Date(), exclude = [] }) => {
  const offers = (await candidateOffers(client, cart.turfId, code, now)).filter((offer) => !exclude.includes(offer.id));
  let codeOffer = code ? offers.find((offer) => offer.code === code) || null : null;
  if (code && !codeOffer) {
    // Not live or not for this venue: load it anyway, to say why it does not work.
    codeOffer = await client.offer.findUnique({ where: { code } });
    if (codeOffer && !exclude.includes(codeOffer.id)) offers.push(codeOffer);
    else codeOffer = null;
  }
  const [uses, visits, ownerRules] = await Promise.all([
    countUses(client, offers.map((offer) => offer.id), userId),
    countVisits(client, userId, cart.turfId, now),
    getOwnerRules(client),
  ]);
  const endInNine = getPlatformSetting('roundOfferPrices') === 1;
  const results = offers.map((offer) => ({
    offer,
    result: evaluateOffer(offer, {
      cart, now, code, endInNine, stats: statsFor(offer, uses, visits), rule: offer.fundedBy === 'OWNER' ? ownerRules[offer.kind] : null,
    }),
  }));
  const codeResult = !code ? null
    : codeOffer ? results.find((entry) => entry.offer.id === codeOffer.id).result
      : { ok: false, reason: 'This code is not valid. Check it and try again.' };
  return { results, best: pickBest(results.filter((entry) => entry.result.ok)), codeResult };
};

/**
 * Inside the checkout transaction: the offer this booking gets, or null. The chosen offer's row is
 * locked and its uses counted again, so two checkouts cannot both take an offer's last use. A typed
 * code that does not work stops the checkout with the reason, so the player never pays a price they
 * were not shown.
 */
export const applyOfferInTransaction = async (tx, { userId, cart, code = null, now = new Date() }) => {
  const exclude = [];
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { best, codeResult } = await findOffers(tx, { userId, cart, code, now, exclude });
    if (code && !codeResult.ok) throw Object.assign(httpError(409, codeResult.reason), { publicCode: 'OFFER_UNAVAILABLE' });
    if (!best) return null;
    await tx.$queryRaw`SELECT id FROM "Offer" WHERE id = ${best.offer.id} FOR UPDATE`;
    const again = await findOffers(tx, { userId, cart, code, now, exclude });
    const confirmed = again.results.find((entry) => entry.offer.id === best.offer.id);
    if (confirmed?.result.ok) return { offer: confirmed.offer, ...confirmed.result };
    if (best.offer.kind === 'COUPON') throw Object.assign(httpError(409, confirmed?.result.reason || 'This offer is no longer available.'), { publicCode: 'OFFER_UNAVAILABLE' });
    exclude.push(best.offer.id);
  }
  return null;
};
