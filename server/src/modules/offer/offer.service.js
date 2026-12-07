// Offers for players (what a venue offers, the price before paying), for owners (their venue's
// offers, within what the super admin allows) and for the super admin (platform offers, every
// venue's offers, owner rules and refund steps). Admin changes are written to the activity log.
import prisma from '../../core/config/db.js';
import { httpError } from '../../core/utils/http-error.js';
import { pageOptions, paginated } from '../../core/utils/paging.js';
import { getPlatformSetting } from '../../core/config/platform-settings.js';
import { calculateBookingAmount, priceCart } from '../booking/booking.repo.js';
import { describeRefundPolicy, getRefundSteps, saveRefundSteps } from '../payment/refund-policy.js';
import { actorFor, recordAdminAction, withAdminLog } from '../admin/admin-activity.js';
import { findOffers, getOwnerRules, loyaltyProgress, normalizeOfferCode, offersStillOpen } from './offer.engine.js';
import {
  describeOffer, discountText, happyHourNote, headlineOffer, headlineValue, isLive, OFFER_KIND_KEYS, OFFER_KINDS, offerConditions,
  offerStatus, slotOfferPrice,
} from './offer.rules.js';

const rupees = (value) => `Rs ${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

// ── Reading offers ───────────────────────────────────────────────────────────

/** Uses (bookings not cancelled) and the discount they got, per offer. */
const usageOf = async (offerIds) => {
  if (!offerIds.length) return new Map();
  const rows = await prisma.bookingGroup.groupBy({
    by: ['offerId'],
    where: { offerId: { in: offerIds }, bookingStatus: { not: 'CANCELLED' } },
    _count: { _all: true },
    _sum: { discountAmount: true },
  });
  return new Map(rows.map((row) => [row.offerId, { uses: row._count._all, discountGiven: Math.round((row._sum.discountAmount || 0) * 100) / 100 }]));
};

const OFFER_INCLUDE = { turf: { select: { id: true, name: true, owner: { select: { id: true, name: true } } } } };

/** An offer as the dashboards show it. */
const dashboardView = (offer, usage, now) => {
  const { uses = 0, discountGiven = 0 } = usage.get(offer.id) || {};
  return {
    ...offer,
    turf: undefined,
    venue: offer.turf ? { id: offer.turf.id, name: offer.turf.name } : null,
    owner: offer.turf?.owner ? { id: offer.turf.owner.id, name: offer.turf.owner.name } : null,
    kindLabel: OFFER_KINDS[offer.kind].label,
    summary: describeOffer(offer),
    conditions: offerConditions(offer),
    status: offerStatus(offer, now, uses),
    uses,
    discountGiven,
  };
};

const withUsage = async (offers, now = new Date()) => {
  const usage = await usageOf(offers.map((offer) => offer.id));
  return offers.map((offer) => dashboardView(offer, usage, now));
};

const LIVE_NOW = (now) => ({
  isActive: true, blockedByAdmin: false, endedAt: null,
  AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
});

/**
 * Live offers players may see, matching `where`: no private codes, no venue offers of a kind the
 * super admin has switched off, none used up. Returns the offers and the owner rules.
 */
const publicOffers = async (where, now = new Date()) => {
  const [offers, rules] = await Promise.all([
    prisma.offer.findMany({ where: { ...where, ...LIVE_NOW(now) }, orderBy: { createdAt: 'asc' } }),
    getOwnerRules(),
  ]);
  const usage = await usageOf(offers.filter((offer) => offer.totalLimit).map((offer) => offer.id));
  const shown = offers.filter((offer) => isLive(offer, now)
    && !(offer.kind === 'COUPON' && !offer.showCode)
    && !(offer.fundedBy === 'OWNER' && !rules[offer.kind].enabled)
    && !(offer.totalLimit && (usage.get(offer.id)?.uses || 0) >= offer.totalLimit));
  return { offers: shown, rules };
};

/** An offer as players see it. */
const playerView = (offer) => ({
  id: offer.id, kind: offer.kind, title: offer.title, summary: describeOffer(offer), headline: headlineOffer(offer),
  conditions: offerConditions(offer), code: offer.kind === 'COUPON' ? offer.code : null, fromPlatform: offer.fundedBy === 'PLATFORM',
  // For the welcome and reward screens: "Rs 200 off", how many first bookings, and the last day.
  discount: discountText(offer), firstN: offer.firstN ?? null, endsAt: offer.endsAt ?? null,
});

/** What players see on a venue page: its live offers and the platform's (private codes left out). */
export const listVenueOffers = async (turfId, now = new Date()) => {
  const { offers } = await publicOffers({ OR: [{ turfId }, { turfId: null }] }, now);
  return offers.map(playerView);
};

/**
 * Short lines for the venue cards: the venue's own offers, the biggest saving first, each with the
 * sports it is for (empty = every sport) so a court's card shows only offers for its sport.
 * Platform offers apply everywhere, so they are shown once on the home screen instead.
 * Returns Map turfId → [{ text, sports }].
 */
export const venueOfferHeadlines = async (turfIds, now = new Date()) => {
  if (!turfIds.length) return new Map();
  const { offers } = await publicOffers({ turfId: { in: turfIds } }, now);
  const byTurf = new Map();
  for (const offer of [...offers].sort((a, b) => headlineValue(b) - headlineValue(a))) {
    byTurf.set(offer.turfId, [...(byTurf.get(offer.turfId) || []), { text: headlineOffer(offer), sports: offer.sports || [] }]);
  }
  return byTurf;
};

/**
 * Happy-hours prices on a venue's slot grid. Each slot a happy-hours offer covers gets
 * `offer: { id, label, note, FULL: { before, after }, HALF: { before, after } | null }`:
 * `note` is the line the apps show once above the grid, and the amounts are the same as checkout
 * (`after` is null when the discount is for the whole booking, not per slot).
 * Changes the courts in place. courts: [{ type, pricing fields, slots: [{ price, startTimeUTC, endTimeUTC }] }].
 */
export const markHappyHourSlots = async (turfId, courts, now = new Date()) => {
  const { offers, rules } = await publicOffers({ kind: 'HAPPY_HOURS', OR: [{ turfId }, { turfId: null }] }, now);
  if (!offers.length) return courts;
  const ruleFor = (offer) => (offer.fundedBy === 'OWNER' ? rules[offer.kind] : null);
  // A slot shows the offer that takes the most off it; on a tie (both per booking), the bigger offer.
  const beats = (a, b, amount) => a.result.discount > b.result.discount
    || (a.result.discount === b.result.discount && headlineValue(a.offer, amount) > headlineValue(b.offer, amount));
  /** The best happy-hours offer for one booking amount, or null when none covers the slot. */
  const priced = (court, slot, amount) => {
    let best = null;
    for (const offer of offers) {
      const result = slotOfferPrice(offer, { price: amount, startsAt: slot.startTimeUTC, sport: court.type }, ruleFor(offer));
      if (result && (!best || beats({ offer, result }, best, amount))) best = { offer, result };
    }
    return best && { offer: best.offer, before: amount, after: best.result.price };
  };
  for (const court of courts) {
    for (const slot of court.slots || []) {
      let full;
      try { full = priced(court, slot, calculateBookingAmount(court, slot, 'FULL')); } catch { continue; }
      if (!full) continue;
      const half = court.allowHalfCourtBooking ? priced(court, slot, calculateBookingAmount(court, slot, 'HALF')) : null;
      slot.offer = {
        id: full.offer.id,
        label: 'Happy hour',
        note: happyHourNote(full.offer),
        FULL: { before: full.before, after: full.after },
        HALF: half ? { before: half.before, after: half.after } : null,
      };
    }
  }
  return courts;
};

/**
 * Platform offers for the home screen. Signed in, offers the player can no longer get (a
 * new-player offer after their first bookings, a per-player limit reached) are left out.
 */
export const listPlatformOffers = async (userId = null, now = new Date()) => {
  const { offers } = await publicOffers({ turfId: null, fundedBy: 'PLATFORM' }, now);
  const stillOpen = userId ? await offersStillOpen(userId, offers) : offers;
  return stillOpen.map(playerView);
};

/**
 * The player's loyalty rewards: every live loyalty offer they have played towards, with progress,
 * and whether a reward is waiting ("On us" when it unlocks). Venue rewards carry the venue.
 */
export const listMyRewards = async (userId, now = new Date()) => {
  const { offers } = await publicOffers({ kind: 'LOYALTY' }, now);
  const withVenue = offers.length
    ? await prisma.offer.findMany({ where: { id: { in: offers.map((o) => o.id) } }, select: { id: true, turf: { select: { id: true, name: true } } } })
    : [];
  const venueOf = new Map(withVenue.map((o) => [o.id, o.turf]));
  const progress = await loyaltyProgress(userId, offers, now);
  return progress
    .filter((p) => p.played > 0)
    .map(({ offer, played, earned, unlocked, inRound }) => ({
      ...playerView(offer),
      maxDiscount: offer.maxDiscount,
      everyN: offer.everyN,
      played,
      earned,
      unlocked,
      inRound,
      venue: venueOf.get(offer.id) || null,
    }))
    .sort((a, b) => Number(b.unlocked) - Number(a.unlocked));
};

/**
 * The price of a checkout before paying: the best offer applied, what happened to a typed code,
 * rewards the player is working towards here, and the refund policy.
 */
export const quote = async (userId, { turfId, items, code: rawCode }, now = new Date()) => {
  const code = normalizeOfferCode(rawCode);
  const cart = await priceCart(turfId, items, now);
  const [{ best, codeResult, results }, steps] = await Promise.all([
    findOffers(prisma, { userId, cart, code, now }),
    getRefundSteps(),
  ]);
  const discount = best ? best.result.discount : 0;
  return {
    subtotal: cart.subtotal,
    discount,
    total: Math.round((cart.subtotal - discount) * 100) / 100,
    applied: best ? {
      id: best.offer.id, title: best.offer.title, summary: describeOffer(best.offer), code: best.offer.code,
      discount, fromPlatform: best.offer.fundedBy === 'PLATFORM',
    } : null,
    code: code ? {
      value: code,
      ok: codeResult.ok,
      // A working code can lose to a bigger automatic offer: say so instead of "invalid".
      message: !codeResult.ok ? codeResult.reason
        : best?.offer.code === code ? 'Code applied.' : 'Your code works, but a better offer is already applied.',
    } : null,
    // Loyalty rewards still to earn here: "Play 2 more bookings here to unlock Rs 100 off."
    rewards: results
      .filter(({ result }) => result.toGo)
      .map(({ offer, result }) => ({
        title: offer.title,
        summary: describeOffer(offer),
        toGo: result.toGo,
        progress: `Play ${result.toGo} more booking${result.toGo === 1 ? '' : 's'}${offer.turfId ? ' here' : ''} to unlock ${discountText(offer)}.`,
      })),
    refundPolicy: describeRefundPolicy(steps, getPlatformSetting('playerCancelCutoffMinutes')),
  };
};

// ── Saving offers ────────────────────────────────────────────────────────────

/** The fields that belong to the offer's kind (others cleared), ready to save. */
const cleanInput = (input) => {
  const is = (kind) => input.kind === kind;
  return {
    title: input.title,
    code: is('COUPON') ? input.code : null,
    showCode: is('COUPON') ? input.showCode : true,
    discountType: input.discountType,
    discountValue: input.discountValue,
    maxDiscount: input.discountType === 'PERCENT' ? input.maxDiscount : null,
    minAmount: input.minAmount || null,
    everyN: is('LOYALTY') ? input.everyN : null,
    firstN: is('NEW_PLAYER') ? input.firstN : null,
    daysOfWeek: is('HAPPY_HOURS') ? input.daysOfWeek : [],
    startMinute: is('HAPPY_HOURS') ? input.startMinute : null,
    endMinute: is('HAPPY_HOURS') ? input.endMinute : null,
    minHours: is('LONG_BOOKING') ? input.minHours : null,
    sports: input.sports,
    startsAt: input.startsAt ? new Date(input.startsAt) : null,
    endsAt: input.endsAt ? new Date(input.endsAt) : null,
    totalLimit: input.totalLimit,
    // A new-player offer is limited by its number of first bookings.
    perPlayerLimit: is('NEW_PLAYER') ? null : input.perPlayerLimit,
    isActive: input.isActive,
  };
};

/** Owners stay inside the super admin's limits for the kind of offer. */
const assertOwnerMayOffer = (input, rules) => {
  const rule = rules[input.kind];
  if (!rule.enabled) throw httpError(403, `${OFFER_KINDS[input.kind].label} offers are not available to venues right now.`);
  if (input.discountType === 'PERCENT' && input.discountValue > rule.maxPercent) {
    throw httpError(400, `${OFFER_KINDS[input.kind].label} offers can give at most ${rule.maxPercent}% off.`);
  }
  if (input.discountType === 'FLAT' && input.discountValue > rule.maxAmount) {
    throw httpError(400, `${OFFER_KINDS[input.kind].label} offers can take at most ${rupees(rule.maxAmount)} off a booking.`);
  }
  if (input.discountType === 'PERCENT' && input.maxDiscount && input.maxDiscount > rule.maxAmount) {
    throw httpError(400, `The most a booking can save is ${rupees(rule.maxAmount)} for this kind of offer.`);
  }
};

/** A taken code reads as a clear message instead of a database error. */
const saveOffer = async (write) => {
  try {
    return await write();
  } catch (error) {
    if (error?.code === 'P2002') throw httpError(409, 'That code is already used by another offer. Choose a different code.');
    throw error;
  }
};

const assertEditable = (offer, input) => {
  if (offer.endedAt) throw httpError(409, 'This offer has ended and can no longer be changed.');
  if (input.kind !== offer.kind) throw httpError(400, 'The kind of offer cannot be changed. End it and create a new one.');
  if ((input.turfId || null) !== offer.turfId) throw httpError(400, 'The venue of an offer cannot be changed. End it and create a new one.');
};

// ── Owners ───────────────────────────────────────────────────────────────────

/** Rules as owners and the dashboards read them: every kind with its label, help and limits. */
const rulesView = (rules) => OFFER_KIND_KEYS.map((kind) => ({ kind, ...OFFER_KINDS[kind], ...rules[kind] }));

/** An owner's offers at their venues, their venues, and what they may offer. */
export const listOwnerOffers = async (ownerId) => {
  const [offers, venues, rules] = await Promise.all([
    prisma.offer.findMany({ where: { fundedBy: 'OWNER', turf: { ownerId } }, include: OFFER_INCLUDE, orderBy: [{ endedAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }] }),
    prisma.turf.findMany({ where: { ownerId }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    getOwnerRules(),
  ]);
  return { offers: await withUsage(offers), venues, rules: rulesView(rules) };
};

const findOwnersOffer = async (ownerId, id) => {
  const offer = await prisma.offer.findFirst({ where: { id, fundedBy: 'OWNER', turf: { ownerId } } });
  if (!offer) throw httpError(404, 'Offer not found');
  return offer;
};

export const createOwnerOffer = async (ownerId, input) => {
  if (!input.turfId) throw httpError(400, 'Choose the venue for this offer.');
  const turf = await prisma.turf.findFirst({ where: { id: input.turfId, ownerId }, select: { id: true } });
  if (!turf) throw httpError(404, 'Venue not found');
  assertOwnerMayOffer(input, await getOwnerRules());
  const offer = await saveOffer(() => prisma.offer.create({
    data: { ...cleanInput(input), kind: input.kind, fundedBy: 'OWNER', turfId: input.turfId, createdById: ownerId },
    include: OFFER_INCLUDE,
  }));
  return (await withUsage([offer]))[0];
};

export const updateOwnerOffer = async (ownerId, id, input) => {
  const offer = await findOwnersOffer(ownerId, id);
  assertEditable(offer, input);
  assertOwnerMayOffer(input, await getOwnerRules());
  // Paused by the admin stays paused, whatever the form says.
  const updated = await saveOffer(() => prisma.offer.update({ where: { id }, data: cleanInput(input), include: OFFER_INCLUDE }));
  return (await withUsage([updated]))[0];
};

export const setOwnerOfferStatus = async (ownerId, id, action) => {
  const offer = await findOwnersOffer(ownerId, id);
  if (offer.endedAt) throw httpError(409, 'This offer has already ended.');
  if (action === 'resume' && offer.blockedByAdmin) throw httpError(409, 'TurfArena paused this offer. Contact support to turn it back on.');
  const data = action === 'end' ? { endedAt: new Date(), isActive: false } : { isActive: action === 'resume' };
  const updated = await prisma.offer.update({ where: { id }, data, include: OFFER_INCLUDE });
  return (await withUsage([updated]))[0];
};

// ── Super admin ──────────────────────────────────────────────────────────────

/** Every offer: platform offers and venue offers, newest first. */
export const adminListOffers = async ({ search = '', status = '', page = 1, pageSize = 25 }) => {
  const paging = pageOptions({ page, pageSize });
  const where = {};
  if (status === 'PLATFORM' || status === 'OWNER') where.fundedBy = status;
  if (status === 'ENDED') where.endedAt = { not: null };
  else if (status) where.endedAt = null;
  if (status === 'PAUSED') where.OR = [{ isActive: false }, { blockedByAdmin: true }];
  const term = search.trim();
  if (term) {
    where.AND = [{ OR: [
      { title: { contains: term, mode: 'insensitive' } },
      { code: { contains: term.toUpperCase() } },
      { turf: { name: { contains: term, mode: 'insensitive' } } },
      { turf: { owner: { name: { contains: term, mode: 'insensitive' } } } },
    ] }];
  }
  const [offers, total, counts] = await Promise.all([
    prisma.offer.findMany({ where, include: OFFER_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: paging.skip, take: paging.pageSize }),
    prisma.offer.count({ where }),
    prisma.offer.groupBy({ by: ['fundedBy'], where: { endedAt: null }, _count: { _all: true } }),
  ]);
  return {
    ...paginated(await withUsage(offers), total, paging.page, paging.pageSize),
    counts: Object.fromEntries(counts.map((row) => [row.fundedBy, row._count._all])),
  };
};

/** Platform offers: paid by the platform, at every venue or one. */
export const createPlatformOffer = async (actorId, input) => {
  if (input.turfId && !(await prisma.turf.findUnique({ where: { id: input.turfId }, select: { id: true } }))) throw httpError(404, 'Venue not found');
  return withAdminLog(actorId, (offer) => ({
    action: 'OFFER_CREATED', targetType: 'OFFER', targetId: offer.id,
    summary: `Platform offer "${offer.title}" created: ${offer.summary}${offer.venue ? ` at ${offer.venue.name}` : ' at every venue'}`,
  }), async () => {
    const offer = await saveOffer(() => prisma.offer.create({
      data: { ...cleanInput(input), kind: input.kind, fundedBy: 'PLATFORM', turfId: input.turfId || null, createdById: actorId },
      include: OFFER_INCLUDE,
    }));
    return (await withUsage([offer]))[0];
  });
};

export const updatePlatformOffer = async (actorId, id, input) => {
  const offer = await prisma.offer.findUnique({ where: { id } });
  if (!offer) throw httpError(404, 'Offer not found');
  if (offer.fundedBy !== 'PLATFORM') throw httpError(403, 'Venue offers are changed by their owner. You can pause or end them.');
  assertEditable(offer, input);
  return withAdminLog(actorId, (updated) => ({
    action: 'OFFER_UPDATED', targetType: 'OFFER', targetId: id, summary: `Platform offer "${updated.title}" changed: ${updated.summary}`,
  }), async () => {
    const updated = await saveOffer(() => prisma.offer.update({ where: { id }, data: cleanInput(input), include: OFFER_INCLUDE }));
    return (await withUsage([updated]))[0];
  });
};

/**
 * Pause, resume or end any offer. Pausing a venue's offer locks it (the owner cannot turn it back
 * on); resuming unlocks it, and it runs again if the owner has it switched on.
 */
export const setOfferStatusByAdmin = async (actorId, id, action) => {
  const offer = await prisma.offer.findUnique({ where: { id }, include: OFFER_INCLUDE });
  if (!offer) throw httpError(404, 'Offer not found');
  if (offer.endedAt) throw httpError(409, 'This offer has already ended.');
  const venueOffer = offer.fundedBy === 'OWNER';
  const data = action === 'end' ? { endedAt: new Date(), isActive: false }
    : venueOffer ? { blockedByAdmin: action === 'pause' } : { isActive: action === 'resume' };
  const verb = { pause: 'paused', resume: 'turned back on', end: 'ended' }[action];
  return withAdminLog(actorId, {
    action: `OFFER_${action.toUpperCase()}`, targetType: 'OFFER', targetId: id,
    summary: `${venueOffer ? `${offer.turf?.name || 'Venue'} offer` : 'Platform offer'} "${offer.title}" ${verb}`,
  }, async () => (await withUsage([await prisma.offer.update({ where: { id }, data, include: OFFER_INCLUDE })]))[0]);
};

export const getOwnerRulesView = async () => rulesView(await getOwnerRules());

/** Saves what owners may offer (every kind at once). Applies to venue offers at once, including running ones. */
export const saveOwnerRules = async (actorId, list) => {
  if (!Array.isArray(list) || list.length !== OFFER_KIND_KEYS.length) throw httpError(400, 'Send a rule for every kind of offer.');
  const clean = list.map((rule) => {
    if (!OFFER_KIND_KEYS.includes(rule?.kind)) throw httpError(400, `Unknown kind of offer: ${rule?.kind}`);
    const maxPercent = Number(rule.maxPercent);
    const maxAmount = Number(rule.maxAmount);
    if (typeof rule.enabled !== 'boolean') throw httpError(400, 'Each rule must be on or off.');
    if (!Number.isFinite(maxPercent) || maxPercent < 1 || maxPercent > 100) throw httpError(400, 'The largest percent must be between 1 and 100.');
    if (!Number.isFinite(maxAmount) || maxAmount < 1 || maxAmount > 100_000) throw httpError(400, 'The largest amount must be between Rs 1 and Rs 1,00,000.');
    return { kind: rule.kind, enabled: rule.enabled, maxPercent, maxAmount };
  });
  if (new Set(clean.map((rule) => rule.kind)).size !== clean.length) throw httpError(400, 'Each kind of offer can appear only once.');
  const before = await getOwnerRules();
  const actor = await actorFor(actorId);
  await prisma.$transaction(async (tx) => {
    for (const rule of clean) {
      await tx.ownerOfferRule.upsert({ where: { kind: rule.kind }, create: { ...rule, updatedById: actorId }, update: { ...rule, updatedById: actorId } });
    }
    const changes = clean.filter((rule) => {
      const old = before[rule.kind];
      return old.enabled !== rule.enabled || old.maxPercent !== rule.maxPercent || old.maxAmount !== rule.maxAmount;
    });
    const words = changes.map((rule) => `${OFFER_KINDS[rule.kind].label}: ${rule.enabled ? `on, up to ${rule.maxPercent}% / ${rupees(rule.maxAmount)}` : 'off'}`);
    await recordAdminAction(tx, actor, {
      action: 'OFFER_RULES_CHANGED', targetType: 'SETTINGS',
      summary: words.length ? `Venue offer options changed: ${words.join('; ')}` : 'Venue offer options saved (no changes)',
      details: Object.fromEntries(changes.map((rule) => [rule.kind, { from: before[rule.kind], to: rule }])),
    });
  });
  return getOwnerRulesView();
};

export const getRefundPolicyView = async () => {
  const steps = await getRefundSteps();
  return { steps, cutoffMinutes: getPlatformSetting('playerCancelCutoffMinutes'), preview: describeRefundPolicy(steps, getPlatformSetting('playerCancelCutoffMinutes')) };
};

/** Replaces the refund steps. Applies to cancellations from now on. */
export const saveRefundPolicy = async (actorId, steps) => {
  const before = await getRefundSteps();
  const words = (list) => (list.length ? list.map((s) => `${s.percent}% from ${s.hoursBefore}h`).join(', ') : 'full refund');
  return withAdminLog(actorId, (view) => ({
    action: 'REFUND_STEPS_CHANGED', targetType: 'SETTINGS',
    summary: `Refund steps: ${words(before)} → ${words(view.steps)}`,
    details: { from: before, to: view.steps },
  }), async () => {
    await saveRefundSteps(steps);
    return getRefundPolicyView();
  });
};
