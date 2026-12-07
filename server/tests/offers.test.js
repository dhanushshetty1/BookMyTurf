// Must stay the first import: later imports open the database connection.
import './helpers/use-test-database.js';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test } from 'node:test';
import {
  describeOffer, discountEndingInNine, evaluateOffer, happyHourNote, headlineOffer, inHappyHours, offerStatus, ownerValue, pickBest,
  priceEndingInNine, slotOfferPrice, splitDiscount, splitPayment,
} from '../src/modules/offer/offer.rules.js';
import { checkRefundSteps, describeRefundPolicy, refundPercentFor } from '../src/modules/payment/refund-policy.js';
import { offerInputSchema } from '../src/modules/offer/offer.validation.js';

// ── Without a database ───────────────────────────────────────────────────────

const NOW = new Date('2026-12-01T06:00:00.000Z'); // Tue 11:30 am IST
const at = (iso) => new Date(iso);
/** A slot of `hours` starting at an IST wall time on 2026-12-0x. */
const slot = (amount, istStart, hours = 1, sport = 'CRICKET') => {
  const startsAt = new Date(`${istStart}+05:30`);
  return { amount, sport, startsAt, endsAt: new Date(startsAt.getTime() + hours * 3_600_000) };
};
const cartOf = (...items) => ({ turfId: 't1', subtotal: items.reduce((s, i) => s + i.amount, 0), items });
const offer = (fields) => ({
  id: crypto.randomUUID(), turfId: null, fundedBy: 'PLATFORM', isActive: true, blockedByAdmin: false, endedAt: null,
  startsAt: null, endsAt: null, code: null, discountType: 'FLAT', discountValue: 100, maxDiscount: null, minAmount: null,
  sports: [], daysOfWeek: [], totalLimit: null, perPlayerLimit: null, createdAt: at('2026-11-01T00:00:00Z'), ...fields,
});
const noStats = { totalUses: 0, playerUses: 0, playerVisits: 0, playedVisits: 0 };
const run = (o, cart, extra = {}) => evaluateOffer(o, {
  cart, now: NOW, stats: { ...noStats, ...extra.stats }, rule: extra.rule ?? null, code: extra.code ?? null, endInNine: extra.endInNine ?? false,
});

test('new player: the first N bookings get the discount, then it stops', () => {
  const welcome = offer({ kind: 'NEW_PLAYER', firstN: 3, title: 'Welcome' });
  const cart = cartOf(slot(800, '2026-12-02T18:00:00'));
  assert.deepEqual(run(welcome, cart).discount, 100);
  assert.equal(run(welcome, cart, { stats: { playerVisits: 2, playerUses: 2 } }).ok, true, 'third booking still gets it');
  assert.equal(run(welcome, cart, { stats: { playerVisits: 3, playerUses: 0 } }).ok, false, 'three bookings already made');
  assert.equal(run(welcome, cart, { stats: { playerVisits: 1, playerUses: 3 } }).ok, false, 'used three times already');
  assert.equal(describeOffer(welcome), 'Rs 100 off your first 3 bookings');
});

test('loyalty: every N played bookings earns one discounted booking', () => {
  const loyal = offer({ kind: 'LOYALTY', everyN: 10, turfId: 't1', fundedBy: 'OWNER' });
  const cart = cartOf(slot(800, '2026-12-02T18:00:00'));
  const nine = run(loyal, cart, { stats: { playedVisits: 9 } });
  assert.equal(nine.ok, false);
  assert.equal(nine.reason, 'Play 1 more booking here to unlock this reward.');
  assert.equal(run(loyal, cart, { stats: { playedVisits: 10 } }).discount, 100);
  assert.equal(run(loyal, cart, { stats: { playedVisits: 14, playerUses: 1 } }).ok, false, 'reward for the first ten already used');
  assert.equal(run(loyal, cart, { stats: { playedVisits: 20, playerUses: 1 } }).ok, true, 'twenty played earns a second reward');
  assert.equal(describeOffer(loyal), 'Rs 100 off after every 10 bookings here');
  assert.equal(run({ ...loyal, turfId: null }, cart, { stats: { playedVisits: 8 } }).reason, 'Play 2 more bookings to unlock this reward.', 'a platform reward counts every venue');
});

test('coupon: needs the typed code, the venue, limits and the minimum amount', () => {
  const coupon = offer({ kind: 'COUPON', code: 'TURF20', discountType: 'PERCENT', discountValue: 20, maxDiscount: 150, turfId: 't1', minAmount: 500 });
  const cart = cartOf(slot(1000, '2026-12-02T18:00:00'));
  assert.equal(run(coupon, cart).ok, false, 'not without the code');
  assert.equal(run(coupon, cart, { code: 'TURF20' }).discount, 150, '20% of 1000 is 200, capped at 150');
  assert.equal(run(coupon, cartOf(slot(400, '2026-12-02T18:00:00')), { code: 'TURF20' }).reason, 'Book for Rs 500 or more to use this offer.');
  assert.equal(run(coupon, { ...cart, turfId: 'other' }, { code: 'TURF20' }).reason, 'This code does not work at this venue.');
  assert.equal(run({ ...coupon, perPlayerLimit: 1 }, cart, { code: 'TURF20', stats: { playerUses: 1 } }).reason, 'You have already used this offer.');
  assert.equal(run({ ...coupon, totalLimit: 50 }, cart, { code: 'TURF20', stats: { totalUses: 50 } }).ok, false);
  assert.equal(run({ ...coupon, endsAt: at('2026-11-30T00:00:00Z') }, cart, { code: 'TURF20' }).reason, 'This offer has ended.');
  assert.equal(run({ ...coupon, isActive: false }, cart, { code: 'TURF20' }).ok, false);
});

test('happy hours and sports: only the slots inside count', () => {
  const morning = offer({ kind: 'HAPPY_HOURS', discountType: 'PERCENT', discountValue: 50, daysOfWeek: [1, 2, 3, 4, 5], startMinute: 6 * 60, endMinute: 10 * 60 });
  assert.equal(inHappyHours(morning, new Date('2026-12-02T07:00:00+05:30')), true, 'Wed 7 am');
  assert.equal(inHappyHours(morning, new Date('2026-12-02T10:00:00+05:30')), false, 'ends at 10');
  assert.equal(inHappyHours(morning, new Date('2026-12-05T07:00:00+05:30')), false, 'Saturday');
  const cart = cartOf(slot(600, '2026-12-02T07:00:00'), slot(800, '2026-12-02T18:00:00'));
  const result = run(morning, cart);
  assert.equal(result.discount, 300, 'half of the 7 am slot only');
  assert.deepEqual(result.eligibleShares, [600, 0]);
  assert.equal(describeOffer(morning), '50% off Mon–Fri, 6 am to 10 am');
  const footballOnly = offer({ kind: 'NEW_PLAYER', firstN: 1, sports: ['FOOTBALL'] });
  assert.equal(run(footballOnly, cart).reason, 'This offer is for football only.');
});

test('longer booking: total hours of the booking', () => {
  const long = offer({ kind: 'LONG_BOOKING', minHours: 2, discountType: 'PERCENT', discountValue: 10 });
  assert.equal(run(long, cartOf(slot(800, '2026-12-02T18:00:00'))).ok, false);
  assert.equal(run(long, cartOf(slot(800, '2026-12-02T18:00:00'), slot(800, '2026-12-02T19:00:00'))).discount, 160);
});

test('owner rules: switched off kinds stop, caps apply even to running offers', () => {
  const venue = offer({ kind: 'NEW_PLAYER', firstN: 1, fundedBy: 'OWNER', turfId: 't1', discountType: 'PERCENT', discountValue: 80 });
  const cart = cartOf(slot(1000, '2026-12-02T18:00:00'));
  assert.equal(run(venue, cart, { rule: { enabled: false, maxPercent: 50, maxAmount: 1000 } }).ok, false);
  assert.equal(run(venue, cart, { rule: { enabled: true, maxPercent: 50, maxAmount: 1000 } }).discount, 500, '80% capped to 50%');
  assert.equal(run(venue, cart, { rule: { enabled: true, maxPercent: 50, maxAmount: 300 } }).discount, 300, 'and to the largest amount');
});

test('a discount always leaves Rs 1 to pay; the best offer wins, ties go to the typed code', () => {
  const big = offer({ kind: 'NEW_PLAYER', firstN: 1, discountValue: 500 });
  assert.equal(run(big, cartOf(slot(300, '2026-12-02T18:00:00'))).discount, 299);
  const a = { offer: offer({ kind: 'NEW_PLAYER', fundedBy: 'OWNER' }), result: { ok: true, discount: 100 } };
  const b = { offer: offer({ kind: 'COUPON', fundedBy: 'OWNER' }), result: { ok: true, discount: 100 } };
  const c = { offer: offer({ kind: 'LONG_BOOKING' }), result: { ok: true, discount: 150 } };
  assert.equal(pickBest([a, b]).offer, b.offer);
  assert.equal(pickBest([a, b, c]).offer, c.offer);
  assert.equal(pickBest([]), null);
});

test('splitting: the discount over slots adds up exactly; payments split by who pays', () => {
  assert.deepEqual(splitDiscount(100, [300, 300, 300]), [33.34, 33.33, 33.33]);
  assert.deepEqual(splitDiscount(50, [600, 0]), [50, 0]);
  assert.equal(splitDiscount(99.99, [1, 2, 3, 4]).reduce((s, v) => Math.round((s + v) * 100) / 100, 0), 99.99);

  // ₹1000 slot, ₹100 off, 3% fee. Platform pays: owner gets 970 as if no offer.
  assert.deepEqual(splitPayment({ paid: 900, discount: 100, fundedBy: 'PLATFORM', commissionPercent: 3 }), { ownerShare: 970, platformFee: -70 });
  // Owner pays: fee on what was paid.
  assert.deepEqual(splitPayment({ paid: 900, discount: 100, fundedBy: 'OWNER', commissionPercent: 3 }), { ownerShare: 873, platformFee: 27 });
  assert.deepEqual(splitPayment({ paid: 1000, commissionPercent: 3 }), { ownerShare: 970, platformFee: 30 });
  assert.equal(ownerValue({ totalAmount: 900, discountAmount: 100, discountFundedBy: 'PLATFORM' }), 1000);
  assert.equal(ownerValue({ totalAmount: 900, discountAmount: 100, discountFundedBy: 'OWNER' }), 900);
});

test('offer status for the dashboards', () => {
  assert.equal(offerStatus(offer({}), NOW), 'ACTIVE');
  assert.equal(offerStatus(offer({ blockedByAdmin: true }), NOW), 'BLOCKED');
  assert.equal(offerStatus(offer({ startsAt: at('2026-12-10T00:00:00Z') }), NOW), 'SCHEDULED');
  assert.equal(offerStatus(offer({ totalLimit: 5 }), NOW, 5), 'USED_UP');
  assert.equal(offerStatus(offer({ endedAt: NOW }), NOW), 'ENDED');
});

test('offer form: each kind needs its own fields; codes are tidied', () => {
  const base = { title: 'Weekend deal', discountType: 'FLAT', discountValue: 100 };
  assert.equal(offerInputSchema.safeParse({ ...base, kind: 'COUPON' }).success, false, 'a coupon needs a code');
  const coupon = offerInputSchema.parse({ ...base, kind: 'COUPON', code: ' week-end 20 ' });
  assert.equal(coupon.code, 'WEEKEND20');
  assert.equal(offerInputSchema.safeParse({ ...base, kind: 'HAPPY_HOURS', startMinute: 600, endMinute: 540 }).success, false);
  assert.equal(offerInputSchema.safeParse({ ...base, kind: 'LOYALTY', everyN: 10, discountType: 'PERCENT', discountValue: 120 }).success, false);
  assert.equal(offerInputSchema.safeParse({ ...base, kind: 'LOYALTY', everyN: 10, ownerId: 'x' }).success, false, 'unknown fields refused');
});

test('refund steps: percent by hours before, sensible steps only, described in words', () => {
  const steps = checkRefundSteps([{ hoursBefore: 6, percent: 50 }, { hoursBefore: 24, percent: 100 }]);
  assert.deepEqual(steps.map((s) => s.hoursBefore), [24, 6]);
  assert.equal(refundPercentFor(steps, 30), 100);
  assert.equal(refundPercentFor(steps, 24), 100);
  assert.equal(refundPercentFor(steps, 10), 50);
  assert.equal(refundPercentFor(steps, 2), 0);
  assert.equal(refundPercentFor([], 0.5), 100, 'no steps: full refund');
  assert.throws(() => checkRefundSteps([{ hoursBefore: 24, percent: 50 }, { hoursBefore: 6, percent: 100 }]), /earlier/);
  assert.throws(() => checkRefundSteps([{ hoursBefore: 6, percent: 50 }, { hoursBefore: 6, percent: 40 }]), /different/);
  assert.throws(() => checkRefundSteps([{ hoursBefore: 6, percent: 50.5 }]), /whole/);
  assert.deepEqual(describeRefundPolicy(steps, 0), [
    'Full refund if you cancel 24 hours before the game or earlier',
    '50% refund if you cancel 6 hours before the game or earlier',
    'No refund after that',
    'Cancel any time before the game starts.',
  ]);
});

test('slot grid: happy-hours price per slot, inside the window and caps only', () => {
  const morning = offer({ kind: 'HAPPY_HOURS', discountType: 'PERCENT', discountValue: 20, daysOfWeek: [1, 2, 3, 4, 5], startMinute: 360, endMinute: 600 });
  const at6 = { price: 1000, startsAt: new Date('2026-12-01T06:00:00+05:30'), sport: 'CRICKET' }; // Tuesday
  assert.deepEqual(slotOfferPrice(morning, at6), { price: 800, discount: 200 });
  assert.equal(slotOfferPrice(morning, { ...at6, startsAt: new Date('2026-12-01T10:00:00+05:30') }), null, 'window end is outside');
  assert.equal(slotOfferPrice(morning, { ...at6, startsAt: new Date('2026-12-06T06:00:00+05:30') }), null, 'Sunday');
  assert.equal(slotOfferPrice({ ...morning, sports: ['FOOTBALL'] }, at6), null, 'other sport');
  assert.equal(slotOfferPrice(morning, { ...at6, price: null }), null, 'no price');
  assert.deepEqual(slotOfferPrice({ ...morning, maxDiscount: 150 }, at6), { price: 850, discount: 150 });
  assert.deepEqual(slotOfferPrice(morning, at6, { enabled: true, maxPercent: 10, maxAmount: 1000 }), { price: 900, discount: 100 }, 'owner rule percent cap');
  assert.deepEqual(slotOfferPrice(morning, at6, { enabled: true, maxPercent: 50, maxAmount: 50 }), { price: 950, discount: 50 }, 'owner rule amount cap');
  assert.deepEqual(slotOfferPrice({ ...morning, discountType: 'FLAT', discountValue: 100 }, at6), { price: null, discount: 0 }, 'flat is per booking: label only');
  assert.deepEqual(slotOfferPrice({ ...morning, minAmount: 2000 }, at6), { price: null, discount: 0 }, 'minimum amount: label only');
  assert.deepEqual(slotOfferPrice({ ...morning, discountValue: 100 }, at6), { price: 1, discount: 999 }, 'leaves Rs 1');
  assert.equal(slotOfferPrice(offer({ kind: 'NEW_PLAYER', firstN: 1 }), at6), null, 'only happy hours show per slot');
});

test('venue card headlines are short', () => {
  assert.equal(headlineOffer(offer({ kind: 'HAPPY_HOURS', discountType: 'PERCENT', discountValue: 20, daysOfWeek: [1, 2, 3, 4, 5], startMinute: 360, endMinute: 600 })), '20% off · Mon–Fri 6–10 am');
  assert.equal(headlineOffer(offer({ kind: 'HAPPY_HOURS', discountType: 'PERCENT', discountValue: 15, startMinute: 600, endMinute: 960 })), '15% off · 10 am–4 pm');
  assert.equal(headlineOffer(offer({ kind: 'NEW_PLAYER', firstN: 1 })), 'Rs 100 off first booking');
  assert.equal(headlineOffer(offer({ kind: 'NEW_PLAYER', firstN: 3 })), 'Rs 100 off first 3 bookings');
  assert.equal(headlineOffer(offer({ kind: 'LOYALTY', everyN: 5 })), 'Rs 100 off after every 5 bookings');
  assert.equal(headlineOffer(offer({ kind: 'LONG_BOOKING', minHours: 2 })), 'Rs 100 off on 2+ hours');
  assert.equal(headlineOffer(offer({ kind: 'COUPON', code: 'PLAY10' })), 'Rs 100 off with code PLAY10');
});

test('prices ending in 9: a % offer rounds the price paid down, inside every Rs limit', () => {
  assert.equal(priceEndingInNine(600), 599);
  assert.equal(priceEndingInNine(612), 609);
  assert.equal(priceEndingInNine(589), 589, 'already ends in 9');
  assert.equal(priceEndingInNine(608.99), 599);
  assert.equal(priceEndingInNine(8), null, 'too small');
  assert.equal(discountEndingInNine(150, 750), 151);
  assert.equal(discountEndingInNine(150, 750, 150), 150, 'a limit holds');

  const welcome = offer({ kind: 'NEW_PLAYER', firstN: 1, discountType: 'PERCENT', discountValue: 20 });
  const at6pm = (amount) => slot(amount, '2026-12-01T18:00:00');
  assert.equal(run(welcome, cartOf(at6pm(750))).discount, 150, 'off unless switched on');
  assert.equal(run(welcome, cartOf(at6pm(750)), { endInNine: true }).discount, 151, 'Rs 750 → Rs 599');
  assert.equal(run(welcome, cartOf(at6pm(765)), { endInNine: true }).discount, 156, 'Rs 612 → Rs 609, never up');
  assert.equal(run({ ...welcome, maxDiscount: 150 }, cartOf(at6pm(750)), { endInNine: true }).discount, 150, "the offer's cap holds");
  assert.equal(run({ ...welcome, fundedBy: 'OWNER', turfId: 't1' }, cartOf(at6pm(750)), {
    endInNine: true, rule: { enabled: true, maxPercent: 50, maxAmount: 150 },
  }).discount, 150, "the owner rule's cap holds");
  assert.equal(run(offer({ kind: 'NEW_PLAYER', firstN: 1, discountValue: 100 }), cartOf(at6pm(750)), { endInNine: true }).discount, 100, 'Rs off offers are left alone');
  assert.equal(run(welcome, cartOf(slot(10, '2026-12-01T18:00:00')), { endInNine: true }).discount, 2, 'too small to round');

  const evenings = offer({ kind: 'HAPPY_HOURS', discountType: 'PERCENT', discountValue: 20, startMinute: 1080, endMinute: 1320 });
  const mixed = cartOf(slot(500, '2026-12-01T17:00:00'), slot(500, '2026-12-01T18:00:00'));
  assert.equal(run(evenings, mixed, { endInNine: true }).discount, 101, 'the whole booking ends in 9 (Rs 900 → Rs 899)');
});

test('happy hours: one line above the slot grid; a whole day reads "all day"', () => {
  assert.equal(happyHourNote(offer({ kind: 'HAPPY_HOURS', discountValue: 101, startMinute: 900, endMinute: 1320 })), 'Happy hour 3–10 pm · Rs 101 off your booking');
  assert.equal(happyHourNote(offer({ kind: 'HAPPY_HOURS', discountType: 'PERCENT', discountValue: 20, maxDiscount: 200, startMinute: 360, endMinute: 600 })), 'Happy hour 6–10 am · 20% off (up to Rs 200)');
  assert.equal(happyHourNote(offer({ kind: 'HAPPY_HOURS', discountValue: 101, minAmount: 1000 })), 'Happy hour all day · Rs 101 off your booking · bookings of Rs 1,000+');
  assert.equal(headlineOffer(offer({ kind: 'HAPPY_HOURS', discountType: 'PERCENT', discountValue: 15 })), '15% off · all day');
});

// ── With a database (set TEST_DATABASE_URL) ──────────────────────────────────

const dbTest = (name, fn) => test(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests',
}, fn);


const loadDb = async () => {
  const [{ default: prisma }, offers, bookingRepo, paymentService, policy] = await Promise.all([
    import('../src/core/config/db.js'),
    import('../src/modules/offer/offer.service.js'),
    import('../src/modules/booking/booking.repo.js'),
    import('../src/modules/payment/payment.service.js'),
    import('../src/modules/payment/refund-policy.js'),
  ]);
  return { prisma, offers, bookingRepo, paymentService, policy };
};

const createdTurfIds = new Set();
const createdUserIds = new Set();
after(async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  const { prisma } = await loadDb();
  await prisma.refundStep.deleteMany({});
  await prisma.ownerOfferRule.deleteMany({});
  await prisma.turf.deleteMany({ where: { id: { in: [...createdTurfIds] } } });
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  await prisma.$disconnect();
});

const HOUR = 3_600_000;
let slotCounter = 0;

/** An owner with a venue and one ₹1000/hour cricket court, an admin, and a player. */
const venue = async () => {
  const { prisma } = await loadDb();
  const mk = async (label, role = 'USER') => {
    const u = await prisma.user.create({ data: { name: label, email: `${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'x', role } });
    createdUserIds.add(u.id);
    return u;
  };
  const owner = await mk('owner', 'OWNER');
  const admin = await mk('admin', 'SUPER_ADMIN');
  const player = await mk('player');
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: `Offer Turf ${crypto.randomUUID().slice(0, 6)}`, location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type: 'CRICKET', pricePerHour: 1000, images: [] } });
  /** A free one-hour slot `hoursAhead` from now (each call a different hour). */
  const newSlot = async (hoursAhead = 48 + (slotCounter += 1)) => {
    const start = new Date(Math.ceil((Date.now() + hoursAhead * HOUR) / HOUR) * HOUR);
    const end = new Date(start.getTime() + HOUR);
    const capacityWindow = await prisma.capacityWindow.create({ data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end } });
    return prisma.slot.create({ data: { courtId: court.id, capacityWindowId: capacityWindow.id, startTimeUTC: start, endTimeUTC: end } });
  };
  return { owner, admin, player, turf, court, newSlot, mk };
};

const offerInput = (fields) => offerInputSchema.parse({ title: 'Test offer', discountType: 'FLAT', discountValue: 100, ...fields });

/** Books (mock payment) one slot for the player; returns the confirmed booking group. */
const book = async (v, player, code) => {
  const { paymentService } = await loadDb();
  const slot = await v.newSlot();
  const order = await paymentService.createOrder(player, { turfId: v.turf.id, items: [{ courtId: v.court.id, slotId: slot.id, bookingType: 'FULL' }], ...(code ? { code } : {}) });
  return order;
};

dbTest('checkout applies the platform welcome offer, saves who paid and splits the payment', async () => {
  process.env.PAYMENT_MODE = 'MOCK';
  const { prisma, offers } = await loadDb();
  const v = await venue();
  const welcome = await offers.createPlatformOffer(v.admin.id, offerInput({ kind: 'NEW_PLAYER', firstN: 2, turfId: v.turf.id }));

  const first = await book(v, v.player);
  assert.equal(first.displayAmount, 900);
  assert.deepEqual(first.offer, { title: 'Test offer', code: null, discount: 100, priceBefore: 1000 });
  const group = await prisma.bookingGroup.findUnique({ where: { id: first.bookingGroupId }, include: { bookings: true, payment: true } });
  assert.equal(group.offerId, welcome.id);
  assert.equal(group.discountFundedBy, 'PLATFORM');
  assert.equal(group.bookings[0].totalAmount, 900);
  assert.equal(group.bookings[0].discountAmount, 100);
  assert.equal(group.payment.amount, 900);
  assert.equal(group.payment.ownerShare + group.payment.platformFee, 900);
  assert.ok(group.payment.ownerShare > 900, 'the owner is paid as if there were no offer');

  assert.equal((await book(v, v.player)).displayAmount, 900, 'second booking');
  assert.equal((await book(v, v.player)).displayAmount, 1000, 'third booking pays full price');

  const log = await prisma.adminAction.findFirst({ where: { targetId: welcome.id } });
  assert.equal(log.action, 'OFFER_CREATED');
});

dbTest('coupon codes: a bad code stops checkout; limits hold; cancelling gives the use back', async () => {
  process.env.PAYMENT_MODE = 'MOCK';
  const { prisma, offers, bookingRepo } = await loadDb();
  const v = await venue();
  const coupon = await offers.createOwnerOffer(v.owner.id, offerInput({ kind: 'COUPON', code: 'SAVE150', discountValue: 150, turfId: v.turf.id, totalLimit: 1 }));
  assert.equal(coupon.status, 'ACTIVE');

  await assert.rejects(book(v, v.player, 'NOPE99'), (e) => e.status === 409 && /not valid/.test(e.message));
  const used = await book(v, v.player, 'save-150');
  assert.equal(used.displayAmount, 850);
  const other = await v.mk('other');
  await assert.rejects(book(v, other, 'SAVE150'), (e) => e.status === 409 && /fully used/.test(e.message));

  // The player cancels: the use comes back.
  await bookingRepo.cancelBookingByPlayer((await prisma.booking.findFirst({ where: { bookingGroupId: used.bookingGroupId } })).id, v.player.id);
  assert.equal((await book(v, other, 'SAVE150')).displayAmount, 850);

  const [listed] = (await offers.listOwnerOffers(v.owner.id)).offers;
  assert.equal(listed.uses, 1);
  assert.equal(listed.discountGiven, 150);
  assert.equal(listed.status, 'USED_UP');
});

dbTest('owners stay inside the admin rules; the admin can pause a venue offer for good', async () => {
  const { offers } = await loadDb();
  const v = await venue();
  const rules = (await offers.getOwnerRulesView()).map((r) => (r.kind === 'HAPPY_HOURS' ? { ...r, enabled: false } : { ...r, maxPercent: 30 }));
  await offers.saveOwnerRules(v.admin.id, rules);

  await assert.rejects(offers.createOwnerOffer(v.owner.id, offerInput({ kind: 'HAPPY_HOURS', turfId: v.turf.id, startMinute: 360, endMinute: 600 })), { status: 403 });
  await assert.rejects(offers.createOwnerOffer(v.owner.id, offerInput({ kind: 'LOYALTY', everyN: 5, turfId: v.turf.id, discountType: 'PERCENT', discountValue: 40 })), { status: 400 });
  const stranger = await v.mk('owner2', 'OWNER');
  await assert.rejects(offers.createOwnerOffer(stranger.id, offerInput({ kind: 'LOYALTY', everyN: 5, turfId: v.turf.id })), { status: 404 });

  const loyalty = await offers.createOwnerOffer(v.owner.id, offerInput({ kind: 'LOYALTY', everyN: 5, turfId: v.turf.id }));
  await offers.setOfferStatusByAdmin(v.admin.id, loyalty.id, 'pause');
  await assert.rejects(offers.setOwnerOfferStatus(v.owner.id, loyalty.id, 'resume'), { status: 409 });
  assert.equal((await offers.setOfferStatusByAdmin(v.admin.id, loyalty.id, 'resume')).status, 'ACTIVE');
  await assert.rejects(offers.updatePlatformOffer(v.admin.id, loyalty.id, offerInput({ kind: 'LOYALTY', everyN: 5, turfId: v.turf.id })), { status: 403 });

  await offers.saveOwnerRules(v.admin.id, (await offers.getOwnerRulesView()).map((r) => ({ ...r, enabled: true, maxPercent: 50 })));
});

dbTest('quote: price before paying, a working code that loses to a better offer, loyalty progress', async () => {
  process.env.PAYMENT_MODE = 'MOCK';
  const { offers } = await loadDb();
  const v = await venue();
  await offers.createOwnerOffer(v.owner.id, offerInput({ kind: 'COUPON', code: `TEN${crypto.randomInt(1000, 9999)}`, discountValue: 10, turfId: v.turf.id }));
  const [{ code }] = (await offers.listOwnerOffers(v.owner.id)).offers;
  await offers.createPlatformOffer(v.admin.id, offerInput({ kind: 'NEW_PLAYER', firstN: 1, turfId: v.turf.id, title: 'Welcome' }));
  await offers.createOwnerOffer(v.owner.id, offerInput({ kind: 'LOYALTY', everyN: 3, turfId: v.turf.id, title: 'Regulars' }));

  const slot = await v.newSlot();
  const quoted = await offers.quote(v.player.id, { turfId: v.turf.id, items: [{ courtId: v.court.id, slotId: slot.id, bookingType: 'FULL' }], code: code.toLowerCase() });
  assert.equal(quoted.subtotal, 1000);
  assert.equal(quoted.discount, 100);
  assert.equal(quoted.total, 900);
  assert.equal(quoted.applied.title, 'Welcome');
  assert.equal(quoted.code.ok, true);
  assert.match(quoted.code.message, /better offer/);
  assert.equal(quoted.rewards[0].progress, 'Play 3 more bookings here to unlock Rs 100 off.');
  assert.equal(quoted.rewards[0].toGo, 3);
  assert.ok(quoted.refundPolicy.length > 0);

  const shown = await offers.listVenueOffers(v.turf.id);
  assert.deepEqual(shown.map((o) => o.kind).sort(), ['COUPON', 'LOYALTY', 'NEW_PLAYER']);
});

dbTest('loyalty: played bookings at the venue unlock the reward', async () => {
  process.env.PAYMENT_MODE = 'MOCK';
  const { prisma, offers } = await loadDb();
  const v = await venue();
  await offers.createOwnerOffer(v.owner.id, offerInput({ kind: 'LOYALTY', everyN: 2, turfId: v.turf.id }));
  for (let i = 0; i < 2; i += 1) assert.equal((await book(v, v.player)).displayAmount, 1000);
  // Both games are played (moved into the past).
  const ids = (await prisma.booking.findMany({ where: { userId: v.player.id }, select: { slotId: true } })).map((b) => b.slotId);
  for (const [i, id] of ids.entries()) {
    const start = new Date(Math.floor(Date.now() / HOUR) * HOUR - (5 + i) * HOUR);
    await prisma.slot.update({ where: { id }, data: { startTimeUTC: start, endTimeUTC: new Date(start.getTime() + HOUR) } });
  }
  assert.equal((await book(v, v.player)).displayAmount, 900, 'the reward');
  assert.equal((await book(v, v.player)).displayAmount, 1000, 'used; the next one comes after two more games');
});

dbTest('refund steps: a late player cancel refunds part; owners always refund in full', async () => {
  const { prisma, offers, bookingRepo } = await loadDb();
  const v = await venue();
  await offers.saveRefundPolicy(v.admin.id, [{ hoursBefore: 24, percent: 100 }, { hoursBefore: 6, percent: 50 }]);

  /** A paid Razorpay booking (made directly, so no real payment is needed). */
  const paidBooking = async (hoursAhead) => {
    const slot = await v.newSlot(hoursAhead);
    const booking = await prisma.booking.create({ data: { userId: v.player.id, turfId: v.turf.id, courtId: v.court.id, slotId: slot.id, totalAmount: 1000, bookingStatus: 'CONFIRMED', paymentStatus: 'SUCCESS' } });
    await prisma.payment.create({ data: { bookingId: booking.id, razorpayOrderId: `order_${crypto.randomUUID()}`, razorpayPaymentId: `pay_${crypto.randomUUID()}`, amount: 1000, platformFee: 30, ownerShare: 970, status: 'SUCCESS', provider: 'RAZORPAY' } });
    return booking;
  };
  const refundOf = async (bookingId) => (await prisma.payment.findUnique({ where: { bookingId }, include: { refund: true } })).refund;

  const late = await paidBooking(10);
  assert.deepEqual(await bookingRepo.playerCancelPreview(late.id, v.player.id), { canCancel: true, paid: 1000, refundPercent: 50, refundAmount: 500 });
  await bookingRepo.cancelBookingByPlayer(late.id, v.player.id);
  assert.equal((await refundOf(late.id)).amountPaise, 50_000);

  const veryLate = await paidBooking(2);
  await bookingRepo.cancelBookingByPlayer(veryLate.id, v.player.id);
  assert.equal(await refundOf(veryLate.id), null, 'no refund under 6 hours');

  const byOwner = await paidBooking(3);
  await bookingRepo.updateBookingStatus(byOwner.id, 'CANCELLED', v.owner.id);
  assert.equal((await refundOf(byOwner.id)).amountPaise, 100_000);

  assert.equal((await offers.getRefundPolicyView()).steps.length, 2);
  await offers.saveRefundPolicy(v.admin.id, []);
});

dbTest('players see offers early: venue cards, happy-hour slots, home banner, savings on bookings', async () => {
  process.env.PAYMENT_MODE = 'MOCK';
  const { prisma, offers } = await loadDb();
  const turfService = await import('../src/modules/turf/turf.service.js');
  const bookingRepo = await import('../src/modules/booking/booking.repo.js');
  const settings = await import('../src/core/config/platform-settings.js');
  const v = await venue();
  const other = await venue();
  const slot = await v.newSlot();
  const { minute, day } = (await import('../src/modules/offer/offer.rules.js')).istDayAndMinute(slot.startTimeUTC);
  await prisma.slot.update({ where: { id: slot.id }, data: { price: 1000 } });
  await offers.createOwnerOffer(v.owner.id, offerInput({
    kind: 'HAPPY_HOURS', discountType: 'PERCENT', discountValue: 20, daysOfWeek: [day], startMinute: minute, endMinute: minute + 60, title: 'Morning', turfId: v.turf.id,
  }));
  await offers.createOwnerOffer(v.owner.id, offerInput({ kind: 'LONG_BOOKING', minHours: 3, turfId: v.turf.id }));
  // For every venue: removed at the end so it does not change other tests' prices.
  const welcome = await offers.createPlatformOffer(v.admin.id, offerInput({ kind: 'NEW_PLAYER', firstN: 1, title: 'Welcome' }));
  try {

    const { turfs } = await turfService.getAllTurfs({ search: v.turf.name });
    assert.deepEqual(turfs[0].offers.map((o) => o.text), [
      headlineOffer({ kind: 'HAPPY_HOURS', discountType: 'PERCENT', discountValue: 20, daysOfWeek: [day], startMinute: minute, endMinute: minute + 60 }),
      'Rs 100 off on 3+ hours',
    ], 'biggest saving first');
    assert.deepEqual((await turfService.getAllTurfs({ search: other.turf.name })).turfs[0].offers, [], 'platform offers stay off the cards');

    const istDate = new Date(slot.startTimeUTC.getTime() + 330 * 60_000).toISOString().slice(0, 10);
    const day1 = await turfService.getTurfDayAvailability(v.turf.id, istDate);
    const marked = day1.courts[0].slots.find((s) => s.id === slot.id);
    const happy = await prisma.offer.findFirst({ where: { turfId: v.turf.id, kind: 'HAPPY_HOURS' } });
    assert.deepEqual(marked.offer, {
      id: happy.id, label: 'Happy hour', note: happyHourNote(happy), FULL: { before: 1000, after: 800 }, HALF: null,
    });
    assert.match(marked.offer.note, /^Happy hour .+ · 20% off$/);
    await prisma.offer.update({ where: { id: happy.id }, data: { discountType: 'FLAT', discountValue: 150 } });
    const flat = (await turfService.getTurfDayAvailability(v.turf.id, istDate)).courts[0].slots.find((s) => s.id === slot.id);
    assert.deepEqual(flat.offer.FULL, { before: 1000, after: null }, 'an amount off the booking: no price per slot');
    assert.match(flat.offer.note, /· Rs 150 off your booking$/);
    await prisma.offer.update({ where: { id: happy.id }, data: { discountType: 'PERCENT', discountValue: 20 } });

    // "Prices ending in 9" (on by default): the price paid is Rs 799, never more than the Rs 800 on the slot.
    const items = [{ courtId: v.court.id, slotId: slot.id, bookingType: 'FULL' }];
    settings.applyPlatformSettings({ roundOfferPrices: 0 });
    assert.equal((await offers.quote(v.player.id, { turfId: v.turf.id, items })).total, 800, 'switched off');
    settings.applyPlatformSettings({ roundOfferPrices: null });
    assert.equal((await offers.quote(v.player.id, { turfId: v.turf.id, items })).total, 799, 'switched on');

    const banner = await offers.listPlatformOffers(null);
    assert.ok(banner.some((o) => o.id === welcome.id), 'signed out: shown');
    assert.ok((await offers.listPlatformOffers(v.player.id)).some((o) => o.id === welcome.id), 'new player: shown');

    const order = await paymentServiceBook(v, slot);
    assert.equal(order.displayAmount, 799, 'checkout matches the quote');
    assert.ok(!(await offers.listPlatformOffers(v.player.id)).some((o) => o.id === welcome.id), 'used: hidden');

    const mine = await bookingRepo.findMyBookings(v.player.id);
    const booked = mine.upcoming.find((b) => b.slotId === slot.id);
    assert.equal(booked.discountAmount, 201);
    assert.equal(booked.bookingGroup.offerTitle, 'Morning');
  } finally {
    await prisma.bookingGroup.updateMany({ where: { offerId: welcome.id }, data: { offerId: null } });
    await prisma.offer.delete({ where: { id: welcome.id } });
  }
});

const paymentServiceBook = async (v, slot) => {
  const { paymentService } = await loadDb();
  return paymentService.createOrder(v.player, { turfId: v.turf.id, items: [{ courtId: v.court.id, slotId: slot.id, bookingType: 'FULL' }] });
};
