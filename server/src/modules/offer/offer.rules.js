// Offer rules with no database access: which offers a booking qualifies for, how much each one
// takes off, how the discount is split over the booking's slots, and how offers are described to
// players. Everything that touches the database lives in offer.repo.js / offer.service.js.

const IST_OFFSET_MS = 330 * 60_000;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SPORT_NAMES = { CRICKET: 'cricket', FOOTBALL: 'football', TENNIS: 'tennis', PICKLEBALL: 'pickleball', BADMINTON: 'badminton' };

/** The kinds of offer, in the order the dashboards list them. */
export const OFFER_KINDS = {
  COUPON: { label: 'Coupon code', help: 'Players type a code at checkout to get the discount.' },
  LOYALTY: { label: 'Loyalty reward', help: 'After every few played bookings at the venue, the next booking is discounted.' },
  NEW_PLAYER: { label: 'New player', help: 'A player\'s first few bookings are discounted automatically.' },
  HAPPY_HOURS: { label: 'Happy hours', help: 'Slots on chosen days and times are discounted automatically.' },
  LONG_BOOKING: { label: 'Longer booking', help: 'Bookings of several hours are discounted automatically.' },
};
export const OFFER_KIND_KEYS = Object.keys(OFFER_KINDS);

/** What owners may offer when the super admin has not changed it. */
export const DEFAULT_OWNER_RULES = {
  COUPON: { enabled: true, maxPercent: 50, maxAmount: 1000 },
  LOYALTY: { enabled: true, maxPercent: 50, maxAmount: 1000 },
  NEW_PLAYER: { enabled: true, maxPercent: 50, maxAmount: 1000 },
  HAPPY_HOURS: { enabled: true, maxPercent: 50, maxAmount: 1000 },
  LONG_BOOKING: { enabled: true, maxPercent: 50, maxAmount: 1000 },
};

/** Razorpay cannot take less than Rs 1, so a discount always leaves at least this much to pay. */
export const MIN_PAYABLE = 1;

const roundMoney = (value) => Math.round(value * 100) / 100;
const rupees = (value) => `Rs ${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Day of the week (0 = Sunday) and minute of the day of an instant, in India time. */
export const istDayAndMinute = (instant) => {
  const local = new Date(new Date(instant).getTime() + IST_OFFSET_MS);
  return { day: local.getUTCDay(), minute: local.getUTCHours() * 60 + local.getUTCMinutes() };
};

/** "6 am", "6:30 pm", "12 am" (midnight). */
const clock = (minute) => {
  const m = ((minute % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  const suffix = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return mm ? `${h12}:${String(mm).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
};

/** "Mon–Fri", "Sat, Sun", "every day". */
export const describeDays = (days) => {
  const set = [...new Set(days || [])].sort((a, b) => a - b);
  if (!set.length || set.length === 7) return 'every day';
  if (set.join() === '1,2,3,4,5') return 'Mon–Fri';
  if (set.join() === '0,6') return 'weekends';
  return set.map((d) => DAY_NAMES[d]).join(', ');
};

const sportList = (sports) => sports.map((s) => SPORT_NAMES[s] || s.toLowerCase()).join(', ');

/** Whether a slot starting at `instant` is inside a happy-hours offer's days and times. */
export const inHappyHours = (offer, instant) => {
  const { day, minute } = istDayAndMinute(instant);
  if (offer.daysOfWeek?.length && !offer.daysOfWeek.includes(day)) return false;
  return minute >= (offer.startMinute ?? 0) && minute < (offer.endMinute ?? 1440);
};

/** "Rs 100 off", "20% off (up to Rs 200)". */
export const discountText = (offer) => (offer.discountType === 'PERCENT'
  ? `${offer.discountValue}% off${offer.maxDiscount ? ` (up to ${rupees(offer.maxDiscount)})` : ''}`
  : `${rupees(offer.discountValue)} off`);

/** One line a player reads: what they get and when. */
export const describeOffer = (offer) => {
  const off = discountText(offer);
  switch (offer.kind) {
    case 'LOYALTY': return `${off} after every ${offer.everyN} bookings${offer.turfId ? ' here' : ''}`;
    case 'NEW_PLAYER': return offer.firstN === 1
      ? `${off} your first booking${offer.turfId ? ' here' : ''}`
      : `${off} your first ${offer.firstN} bookings${offer.turfId ? ' here' : ''}`;
    case 'HAPPY_HOURS': return `${off} ${describeDays(offer.daysOfWeek)}, ${clock(offer.startMinute ?? 0)} to ${clock(offer.endMinute ?? 1440)}`;
    case 'LONG_BOOKING': return `${off} when you book ${offer.minHours} hours or more`;
    default: return `${off} with code ${offer.code}`;
  }
};

/** "6–10 am", "6 am–2 pm": a time window, short. */
const clockRange = (startMinute, endMinute) => {
  if (startMinute <= 0 && endMinute >= 1440) return 'all day';
  const [from, to] = [clock(startMinute), clock(endMinute)];
  const [fromTime, fromSuffix] = from.split(' ');
  const [toTime, toSuffix] = to.split(' ');
  return fromSuffix === toSuffix ? `${fromTime}–${toTime} ${toSuffix}` : `${from}–${to}`;
};

/**
 * A few words for a venue card: "20% off · 6–10 am", "Rs 100 off first booking".
 * Shorter than describeOffer; the venue page and checkout give the full terms.
 */
/** "20% off", "Rs 100 off": the discount without its cap. */
const shortDiscount = (offer) => (offer.discountType === 'PERCENT' ? `${offer.discountValue}% off` : `${rupees(offer.discountValue)} off`);

export const headlineOffer = (offer) => {
  const off = shortDiscount(offer);
  switch (offer.kind) {
    case 'HAPPY_HOURS': {
      const days = describeDays(offer.daysOfWeek);
      const window = clockRange(offer.startMinute ?? 0, offer.endMinute ?? 1440);
      return `${off} · ${days === 'every day' ? window : `${days} ${window}`}`;
    }
    case 'NEW_PLAYER': return `${off} first ${offer.firstN === 1 ? 'booking' : `${offer.firstN} bookings`}`;
    case 'LOYALTY': return `${off} after every ${offer.everyN} bookings`;
    case 'LONG_BOOKING': return `${off} on ${offer.minHours}+ hours`;
    default: return `${off} with code ${offer.code}`;
  }
};

/**
 * The line above the slot grid for a happy-hours offer: "Happy hour 3–10 pm · Rs 101 off your
 * booking", "Happy hour 6–10 am · 20% off (up to Rs 200)", with the minimum booking if there is one.
 */
export const happyHourNote = (offer) => {
  const window = clockRange(offer.startMinute ?? 0, offer.endMinute ?? 1440);
  const off = offer.discountType === 'PERCENT' ? discountText(offer) : `${discountText(offer)} your booking`;
  const minimum = offer.minAmount ? ` · bookings of ${rupees(offer.minAmount)}+` : '';
  return `Happy hour ${window} · ${off}${minimum}`;
};

/** Roughly how much an offer takes off a booking of `price`, to choose which offer a card shows. */
export const headlineValue = (offer, price = 1000) => (offer.discountType === 'PERCENT'
  ? Math.min((price * offer.discountValue) / 100, offer.maxDiscount ?? Infinity)
  : offer.discountValue);

/**
 * What a happy-hours offer does to one slot on the slot grid, or null when it does not cover it.
 * `price` is what booking the slot costs (as at checkout). Returns { price: the price after the offer, or null when it cannot be shown per slot (an amount
 * off the whole booking, or a minimum booking amount), discount }. The checkout quote stays the
 * final word: it applies one offer per booking and the player's own limits.
 */
export const slotOfferPrice = (offer, { price, startsAt, sport }, rule = null) => {
  if (offer.kind !== 'HAPPY_HOURS' || !(price > 0)) return null;
  if (offer.sports?.length && !offer.sports.includes(sport)) return null;
  if (!inHappyHours(offer, startsAt)) return null;
  if (offer.discountType !== 'PERCENT' || offer.minAmount) return { price: null, discount: 0 };
  let discount = Math.round((price * Math.min(offer.discountValue, rule?.maxPercent ?? 100)) / 100);
  if (offer.maxDiscount) discount = Math.min(discount, offer.maxDiscount);
  if (rule) discount = Math.min(discount, rule.maxAmount);
  discount = roundMoney(Math.min(discount, Math.max(0, price - MIN_PAYABLE)));
  return discount > 0 ? { price: roundMoney(price - discount), discount } : { price: null, discount: 0 };
};

/** The fine print: minimum amount, sports, end date. */
export const offerConditions = (offer) => {
  const lines = [];
  if (offer.minAmount) lines.push(`On bookings of ${rupees(offer.minAmount)} or more`);
  if (offer.sports?.length) lines.push(`For ${sportList(offer.sports)} only`);
  if (offer.perPlayerLimit && offer.kind !== 'NEW_PLAYER') lines.push(offer.perPlayerLimit === 1 ? 'Once per player' : `Up to ${offer.perPlayerLimit} times per player`);
  if (offer.endsAt) lines.push(`Ends ${new Date(offer.endsAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}`);
  return lines;
};

/** Whether an offer is switched on and inside its dates (not whether a booking qualifies). */
export const isLive = (offer, now) => offer.isActive && !offer.blockedByAdmin && !offer.endedAt
  && (!offer.startsAt || new Date(offer.startsAt) <= now) && (!offer.endsAt || new Date(offer.endsAt) > now);

/** Where an offer stands, for the dashboards. */
export const offerStatus = (offer, now, totalUses = 0) => {
  if (offer.endedAt) return 'ENDED';
  if (offer.blockedByAdmin) return 'BLOCKED';
  if (!offer.isActive) return 'PAUSED';
  if (offer.endsAt && new Date(offer.endsAt) <= now) return 'EXPIRED';
  if (offer.startsAt && new Date(offer.startsAt) > now) return 'SCHEDULED';
  if (offer.totalLimit && totalUses >= offer.totalLimit) return 'USED_UP';
  return 'ACTIVE';
};

/** The largest price at or below `price` that ends in 9 (600 → 599, 612 → 609, 589 → 589); null below Rs 9. */
export const priceEndingInNine = (price) => (price >= 9 ? Math.floor((price - 9) / 10 + 1e-9) * 10 + 9 : null);

/**
 * A % offer's discount, raised so the price paid ends in 9 (Rs 600 → Rs 599). That is under Rs 10
 * more off, and only when it stays inside every Rs limit (`limit`: the offer's cap, the owner rule,
 * what the offer covers) and leaves Rs 1 to pay. Otherwise the discount is unchanged.
 */
export const discountEndingInNine = (discount, subtotal, limit = Infinity) => {
  const price = priceEndingInNine(roundMoney(subtotal - discount));
  if (price === null || price < MIN_PAYABLE) return discount;
  const raised = roundMoney(subtotal - price);
  return raised <= limit ? raised : discount;
};

/**
 * Whether a booking gets this offer and how much it takes off.
 *
 * cart:  { turfId, subtotal, items: [{ amount, sport, startsAt, endsAt }] }
 * stats: { totalUses, playerUses, playerVisits, playedVisits } for this offer and player:
 *        playerVisits = the player's active bookings, playedVisits = their played bookings (both at
 *        the offer's venue, or everywhere for an offer at every venue).
 * rule:  the owner rule for the offer's kind (venue offers only).
 * endInNine: round the price after a % offer down to end in 9 (the admin's "Prices ending in 9").
 *
 * Returns { ok: true, discount, itemShares } or { ok: false, reason } (the reason is shown to players).
 */
export const evaluateOffer = (offer, { cart, now, stats, rule = null, code = null, endInNine = false }) => {
  const no = (reason) => ({ ok: false, reason });
  if (!isLive(offer, now)) return no(offer.endsAt && new Date(offer.endsAt) <= now ? 'This offer has ended.' : 'This offer is not available right now.');
  if (offer.fundedBy === 'OWNER' && rule && !rule.enabled) return no('This offer is not available right now.');
  if (offer.turfId && offer.turfId !== cart.turfId) return no('This code does not work at this venue.');
  if (offer.kind === 'COUPON' && (!code || code !== offer.code)) return no('Enter the code to use this offer.');

  if (offer.totalLimit && stats.totalUses >= offer.totalLimit) return no('This offer has been fully used.');
  if (offer.perPlayerLimit && stats.playerUses >= offer.perPlayerLimit) {
    return no(offer.perPlayerLimit === 1 ? 'You have already used this offer.' : `You have used this offer ${offer.perPlayerLimit} times already.`);
  }

  const shares = cart.items.map((item) => {
    if (offer.sports?.length && !offer.sports.includes(item.sport)) return 0;
    if (offer.kind === 'HAPPY_HOURS' && !inHappyHours(offer, item.startsAt)) return 0;
    return item.amount;
  });
  const eligibleAmount = roundMoney(shares.reduce((sum, value) => sum + value, 0));
  if (eligibleAmount <= 0) {
    if (offer.kind === 'HAPPY_HOURS') return no(`This offer is for slots ${describeDays(offer.daysOfWeek)}, ${clock(offer.startMinute ?? 0)} to ${clock(offer.endMinute ?? 1440)}.`);
    return no(`This offer is for ${sportList(offer.sports)} only.`);
  }
  if (offer.minAmount && cart.subtotal < offer.minAmount) return no(`Book for ${rupees(offer.minAmount)} or more to use this offer.`);

  if (offer.kind === 'LONG_BOOKING') {
    const hours = cart.items.reduce((sum, item, i) => sum + (shares[i] ? (new Date(item.endsAt) - new Date(item.startsAt)) / 3_600_000 : 0), 0);
    if (hours + 1e-9 < offer.minHours) return no(`Book ${offer.minHours} hours or more to get this offer.`);
  }
  if (offer.kind === 'NEW_PLAYER') {
    if (stats.playerVisits >= offer.firstN || stats.playerUses >= offer.firstN) {
      return no(offer.turfId ? 'This offer is for new players at this venue.' : 'This offer is for new players.');
    }
  }
  if (offer.kind === 'LOYALTY') {
    const earned = Math.floor(stats.playedVisits / offer.everyN);
    if (earned <= stats.playerUses) {
      const toGo = offer.everyN - (stats.playedVisits % offer.everyN);
      return { ...no(`Play ${toGo} more booking${toGo === 1 ? '' : 's'}${offer.turfId ? ' here' : ''} to unlock this reward.`), toGo };
    }
  }

  let discount = offer.discountType === 'PERCENT'
    ? Math.round((eligibleAmount * Math.min(offer.discountValue, rule?.maxPercent ?? 100)) / 100)
    : offer.discountValue;
  if (offer.discountType === 'PERCENT' && offer.maxDiscount) discount = Math.min(discount, offer.maxDiscount);
  if (rule) discount = Math.min(discount, rule.maxAmount);
  discount = roundMoney(Math.min(discount, eligibleAmount, Math.max(0, cart.subtotal - MIN_PAYABLE)));
  if (endInNine && offer.discountType === 'PERCENT' && discount > 0) {
    const limit = Math.min(offer.maxDiscount || Infinity, rule ? rule.maxAmount : Infinity, eligibleAmount);
    discount = discountEndingInNine(discount, cart.subtotal, limit);
  }
  if (discount <= 0) return no('This booking is too small for this offer.');
  return { ok: true, discount, eligibleShares: shares };
};

/**
 * The best offer for a booking: the biggest discount; on a tie the code the player typed,
 * then the platform's offer, then the oldest. `candidates` are [{ offer, result }] with result.ok.
 */
export const pickBest = (candidates) => [...candidates].sort((a, b) => (
  b.result.discount - a.result.discount
  || Number(b.offer.kind === 'COUPON') - Number(a.offer.kind === 'COUPON')
  || Number(b.offer.fundedBy === 'PLATFORM') - Number(a.offer.fundedBy === 'PLATFORM')
  || new Date(a.offer.createdAt) - new Date(b.offer.createdAt)
))[0] || null;

/**
 * Splits a discount over the booking's slots in proportion to the part of each slot the offer
 * covers (in paise, so the parts add up exactly). Returns the discount for each slot.
 */
export const splitDiscount = (discount, eligibleShares) => {
  const totalPaise = Math.round(discount * 100);
  const base = eligibleShares.reduce((sum, value) => sum + value, 0);
  if (!base || !totalPaise) return eligibleShares.map(() => 0);
  const parts = eligibleShares.map((value) => Math.floor((totalPaise * value) / base));
  let left = totalPaise - parts.reduce((sum, value) => sum + value, 0);
  for (let i = 0; left > 0; i = (i + 1) % parts.length) {
    if (eligibleShares[i] > 0) { parts[i] += 1; left -= 1; }
  }
  return parts.map((paise) => paise / 100);
};

/**
 * Who gets what from an online payment. The platform fee is taken from the price before an offer
 * the platform pays for (the owner is paid as if there were no offer), and from the price after an
 * offer the owner pays for. ownerShare + platformFee always equals what the player paid.
 */
export const splitPayment = ({ paid, discount = 0, fundedBy = null, commissionPercent }) => {
  const base = fundedBy === 'PLATFORM' ? paid + discount : paid;
  const fee = roundMoney((base * commissionPercent) / 100);
  const ownerShare = roundMoney(base - fee);
  return { ownerShare, platformFee: roundMoney(paid - ownerShare) };
};

/** What the venue earns from a booking: the price paid, plus any discount the platform paid for. */
export const ownerValue = (booking) => roundMoney(booking.totalAmount + (booking.discountFundedBy === 'PLATFORM' ? booking.discountAmount || 0 : 0));
