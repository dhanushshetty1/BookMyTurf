// Typed text → a menu step, without AI: free, instant and predictable. Words for sports, days,
// times of day and common requests (English plus a few Hindi words) pick the step and fill in its
// params. Returns null when nothing fits: the apps then ask the AI, or show the main menu.
// The menu service still checks the step against the role and its params, like a tap.
import { normalizeWatchCode } from '../../live-match/live-match.code.js';
import { istDate, istToUtc } from '../chat.time.js';

const DAY_MS = 86_400_000;

const SPORT_WORDS = [
  ['FOOTBALL', /\b(football|soccer|futsal|5 ?a ?side|7 ?a ?side)\b/],
  ['CRICKET', /\b(cricket|box cricket|nets)\b/],
  ['PICKLEBALL', /\b(pickle ?ball|pickle)\b/],
  ['BADMINTON', /\b(badminton|shuttle|shuttlecock)\b/],
  ['TENNIS', /\b(tennis)\b/],
];

const PART_WORDS = [
  ['morning', /\b(morning|mornings|subah|early)\b/],
  ['afternoon', /\b(afternoon|noon|dopahar)\b/],
  ['evening', /\b(evening|evenings|shaam|sham|after work)\b/],
  ['night', /\b(night|tonight|late|raat)\b/],
];

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Words that carry no venue name, left out when the rest of the text is used as a search. */
const FILLER = new Set(`a an the i me my we us our you your to for of on at in near around by with and or please pls plz
  want wanna need looking look find search show get give can could would like some any is are there it this that
  book booking bookings slot slots free available availability turf turfs court courts ground grounds venue venues
  play playing game games match today tonight tomorrow tmrw tmr kal aaj parso day after next this coming week weekend
  morning afternoon evening night noon subah shaam sham raat dopahar early late pm am time hour hours hr hrs
  football soccer futsal cricket box nets tennis pickleball pickle badminton shuttle side
  mon monday tue tuesday wed wednesday thu thursday fri friday sat saturday sun sunday
  jan feb mar apr may jun jul aug sep oct nov dec january february march april june july august september october november december
  st nd rd th one two three four five six seven eight nine ten hi hello hey
  what whats which where when who how is was do does did be about tell know there details detail info number`.split(/\s+/));

const normalize = (raw) => String(raw ?? '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9:@.\s]/g, ' ').replace(/\s+/g, ' ').trim();

/** "2026-12-08" for today plus `n` days, India time. */
const plusDays = (now, n) => istDate(new Date(istToUtc(istDate(now), 12 * 60).getTime() + n * DAY_MS));

/** A day named in the text (today, tomorrow, kal, a weekday, "12 dec"), or null. */
export const dayOf = (text, now) => {
  if (/\b(day after tomorrow|parso)\b/.test(text)) return plusDays(now, 2);
  if (/\b(tomorrow|tmrw|tmr|tomo|kal)\b/.test(text)) return plusDays(now, 1);
  if (/\b(today|tonight|aaj|now)\b/.test(text)) return plusDays(now, 0);
  if (/\byesterday\b/.test(text)) return plusDays(now, -1);
  const weekday = text.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/);
  if (weekday) {
    const today = istToUtc(istDate(now), 12 * 60).getUTCDay();
    const ahead = (WEEKDAYS.indexOf(weekday[1]) - today + 7) % 7;
    return plusDays(now, ahead);
  }
  const dm = text.match(/\b(\d{1,2})(?:st|nd|rd|th)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/)
    || text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})(?:st|nd|rd|th)?\b/);
  if (dm) {
    const [day, month] = /^\d/.test(dm[1]) ? [Number(dm[1]), dm[2]] : [Number(dm[2]), dm[1]];
    const today = istDate(now);
    let year = Number(today.slice(0, 4));
    const iso = (y) => `${y}-${String(MONTHS.indexOf(month) + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (iso(year) < today) year += 1;
    const date = iso(year);
    // A date that does not exist (31 Feb) is left out.
    return istDate(istToUtc(date, 12 * 60)) === date ? date : null;
  }
  return null;
};

/** The time of day named in the text ("evening", "7 pm", "19:00"), or null. */
export const partOf = (text) => {
  const clock = text.match(/\b(\d{1,2})(?::(\d{2}))? ?(am|pm)\b/) || text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (clock) {
    let hour = Number(clock[1]) % 24;
    if (clock[3] === 'pm' && hour < 12) hour += 12;
    if (clock[3] === 'am' && hour === 12) hour = 0;
    return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night';
  }
  return PART_WORDS.find(([, re]) => re.test(text))?.[0] ?? null;
};

export const sportOf = (text) => SPORT_WORDS.find(([, re]) => re.test(text))?.[0] ?? null;

/** A six-digit booking code. */
const bookingCodeOf = (text) => text.match(/\b(\d{6})\b/)?.[1] ?? null;

/** A live match code: six characters with a digit, or typed in capitals ("K7M4QX", "ABCDEF"). */
const watchCodeOf = (raw) => {
  for (const token of String(raw).split(/[^A-Za-z0-9-]+/)) {
    const code = normalizeWatchCode(token);
    if (code && (/\d/.test(token) || token === token.toUpperCase()) && !/^\d+$/.test(code)) return code;
  }
  return null;
};

/** The venue words: what follows "at", "in" or "near", else whatever is left after the known words. */
const venueWordsOf = (text) => {
  const named = text.match(/\b(?:at|in|near|around)\s+([a-z][a-z0-9 ]*)/);
  const words = (named ? named[1] : text).split(' ').filter((w) => w && !FILLER.has(w) && !/^\d/.test(w));
  const search = words.join(' ').slice(0, 80).trim();
  return search.length >= 3 ? search : null;
};

const has = (text, re) => re.test(text);
const RULES_WORDS = /\b(rule|rules|policy|policies|how much|how do|how does|how to|percent|percentage|work|works)\b/;
const NOTIFY_WORDS = /\b(notifications?|notify|notified|alerts?|push|reminders?)\b/;
const GREETING = /^(hi+|hello|hey|hlo|namaste|menu|main menu|start|home|back|ok|okay|thanks|thank you)$/;
const step = (name, params = {}) => ({ step: name, params });

const matchPlayer = (text, raw, now) => {
  const sport = sportOf(text);
  const date = dayOf(text, now);
  const part = partOf(text);
  if (has(text, /\b(live|score|scores|scoring|scorecard|watch|streaming)\b/) || has(text, /\bmatch code\b/)) {
    const code = watchCodeOf(raw);
    return code ? step('p.watch', { code }) : step('p.live');
  }
  if (has(text, NOTIFY_WORDS)) return step('help', { topic: 'notifications' });
  if (has(text, /\b(refund|refunds|refunded|money back|paisa|paise wapas|wapas)\b/)) {
    return has(text, RULES_WORDS) ? step('help', { topic: 'refunds' }) : step('p.refunds');
  }
  if (has(text, /\b(cancel|cancell?ing|cancell?ation|cancell?ed)\b/)) {
    return has(text, RULES_WORDS) ? step('help', { topic: 'refunds' }) : step('p.bookings', { which: 'upcoming', for: 'cancel' });
  }
  if (has(text, /\b(reschedul\w*|postpone|prepone|change (the |my )?(time|date|slot|day)|move my)\b/)) return step('help', { topic: 'reschedule' });
  if (has(text, /\b(offers?|discounts?|coupons?|promo\w*|deals?|cashback|rewards?|loyalty|code for)\b/)) return step('p.offers');
  if (has(text, /\b(pay|paid|paying|payment|payments|upi|razorpay|charged|deducted|debited|transaction)\b/)) return step('help', { topic: 'paying' });
  if (has(text, /\b(entry pass|pass|qr|check ?in|gate)\b/)) return step('help', { topic: 'entry-pass' });
  if (has(text, /\b(my (booking|bookings|game|games|slot|slots|match|matches)|next (game|booking|match)|upcoming|booked|when is my|history|past (games|bookings))\b/) || bookingCodeOf(text)) {
    return step('p.bookings', { which: has(text, /\b(past|previous|history|old|played)\b/) ? 'past' : 'upcoming' });
  }
  if (has(text, /\bhalf ?court\b/)) return step('help', { topic: 'half-court' });
  if (has(text, /\b(court set|any court|any free court)\b/)) return step('help', { topic: 'court-sets' });
  if (has(text, /\b(password|forgot|login|log in|sign in|signed out|sign out|logout|log out|delete (my )?account|my account|otp)\b/)) return step('help', { topic: 'account' });
  if (has(text, /\b(offline|update needed|update the app|back soon|not loading|crash\w*)\b/)) return step('help', { topic: 'app-trouble' });
  if (has(text, /\b(list my (venue|turf)|own a turf|my own turf|owner account|become (an )?owner|register my (venue|turf)|partner with)\b/)) return step('help', { topic: 'become-owner' });
  if (has(text, /\bhow (do|to|can|does) (i |we )?book/)) return step('help', { topic: 'booking' });
  if (has(text, /\b(address|location|directions?|where is|timings?|opening|closing|phone|contact|facilit\w*|parking|amenit\w*|price|prices|rate|rates|cost|charges|how much)\b/)) {
    const search = venueWordsOf(text.replace(/\b(address|location|directions?|where is|timings?|opening|closing|phone|contact|number|facilit\w*|parking|amenit\w*|price|prices|rate|rates|cost|charges|how much|details?|info)\b/g, ' '));
    return step('p.venues', { for: 'info', ...(search ? { search } : {}) });
  }
  if (sport || date || part || has(text, /\b(book|booking|slot|slots|free|availab\w*|turf|turfs|court|courts|ground|play|game)\b/)) {
    const search = venueWordsOf(text);
    return step('p.venues', {
      for: 'book', ...(sport ? { sport } : {}), ...(date ? { date } : {}), ...(part ? { part } : {}), ...(search ? { search } : {}),
    });
  }
  if (has(text, /\b(venues?|turfs?)\b/)) return step('p.venues', { for: 'info' });
  return null;
};

const matchOwner = (text, now) => {
  const code = bookingCodeOf(text);
  if (code) return step('o.list', { customer: code });
  if (has(text, NOTIFY_WORDS)) return step('help', { topic: 'notifications' });
  if (has(text, /\b(walk ?ins?|offline booking|phone booking|counter booking|add (a )?booking)\b/)) return step('help', { topic: 'walk-in' });
  if (has(text, /\b(check ?ins?|checking in|scan|scanner|gate|qr|entry pass)\b/)) return step('help', { topic: 'gate-check-in' });
  if (has(text, /\b(day ?board|board)\b/)) return step('help', { topic: 'day-board' });
  if (has(text, /\b(block|blocking|holiday|holidays|shut|closed for)\b/)) return step('help', { topic: 'block-day' });
  if (has(text, /\b(court set|court sets)\b/)) return step('help', { topic: 'owner-court-sets' });
  if (has(text, /\b(open (more )?slots|generate|add slots|create slots|more slots|slots)\b/)) return step('help', { topic: 'add-slots' });
  if (has(text, /\b(price|prices|pricing|rate|rates)\b/)) return step('help', { topic: 'prices' });
  if (has(text, /\b(fee|fees|payout|payouts|commission|settlement|statement)\b/)) return step('help', { topic: 'fee-payouts' });
  if (has(text, /\b(offers?|discounts?|coupons?|promo\w*)\b/)) {
    return has(text, /\b(create|make|add|new|how|start)\b/) ? step('help', { topic: 'create-offer' }) : step('o.offers');
  }
  if (has(text, /\b(cancell?ed|cancellations)\b/)) return step('o.list', { status: 'CANCELLED' });
  if (has(text, /\b(cancel|call off|called off|rain)\b/)) return step('help', { topic: 'cancel-for-customer' });
  if (has(text, /\brefunds?\b/)) return step('help', { topic: 'refunds' });
  if (has(text, /\b(password|forgot|login|sign in|signed out|account|otp)\b/)) return step('help', { topic: 'account' });
  const date = dayOf(text, now);
  if (has(text, /\b(earn\w*|revenue|income|money|sales|collection|made|schedule|summary)\b/) || (!date && has(text, /\btoday\b/))) {
    return date && date !== istDate(now) ? step('o.list', { date }) : step('o.today');
  }
  if (date) return date === istDate(now) ? step('o.today') : step('o.list', { date });
  if (has(text, /\b(bookings?|games?|customers?|players?|who)\b/)) return step('o.bookings');
  if (has(text, /\b(venues?|courts?|turfs?)\b/)) return step('o.venues');
  return null;
};

const FIND_NOUNS = [
  ['booking', /\b(bookings?)\b/], ['payment', /\b(payments?|transactions?)\b/],
  ['venue', /\b(venues?|turfs?)\b/], ['person', /\b(person|people|users?|accounts?|players?|owners?|customers?)\b/],
];

const matchAdmin = (text, raw, role) => {
  const isSuper = role === 'SUPER_ADMIN';
  const code = bookingCodeOf(text);
  if (code) return step('a.search', { what: 'booking', search: code });
  const email = String(raw).match(/[^\s@]+@[^\s@]+\.[^\s@]+/)?.[0];
  if (email) return step('a.search', { what: 'person', search: email.slice(0, 80) });
  const phone = text.match(/\b(\+?\d{10,12})\b/)?.[1];
  if (phone) return step('a.search', { what: 'person', search: phone });
  if (has(text, /\b(find|search|look ?up|lookup|where is)\b/)) {
    const [what] = FIND_NOUNS.find(([, re]) => re.test(text)) || [];
    if (!what) return step('a.find');
    const rest = text.replace(/\b(find|search|look ?up|lookup|where is|for|of|named|called|with|the|a|an|me|please)\b/g, ' ')
      .replace(FIND_NOUNS.find(([w]) => w === what)[1], ' ').replace(/\s+/g, ' ').trim();
    return step('a.search', { what, ...(rest.length >= 2 ? { search: rest.slice(0, 80) } : {}) });
  }
  if (has(text, /\b(no slots|without slots|nothing bookable|not bookable)\b/)) return step('a.venues', { status: 'NO_SLOTS' });
  if (has(text, /\bmaintenance\b/)) return step('a.venues', { status: 'MAINTENANCE' });
  if (has(text, /\b(hidden|inactive) (venues?|turfs?)\b/)) return step('a.venues', { status: 'INACTIVE' });
  if (has(text, /\b(suspended|banned|blocked) (accounts?|users?|players?|owners?|people)\b/)) return step('a.people', { status: 'inactive' });
  if (has(text, /\bdeleted (accounts?|users?|players?|owners?|people)\b/)) return step('a.people', { status: 'deleted' });
  if (has(text, /\brefunds?\b/)) {
    if (has(text, /\b(rule|rules|policy|policies|steps|percent)\b/)) return step('a.settings');
    return has(text, /\b(how|settle|recheck|mark)\b/) ? step('help', { topic: 'stuck-refund' }) : step('a.refunds');
  }
  if (has(text, /\b(attention|pending|todo|to do|issues?|problems?|urgent|alerts?)\b/)) return step('a.attention');
  if (isSuper && has(text, /\b(activity|log|logs|audit|who changed)\b/)) return step('a.activity');
  if (isSuper && has(text, /\b(owner requests?|applications?|approve|approval)\b/)) return step('help', { topic: 'owner-requests' });
  if (has(text, /\b(suspend|restore|reset|sign out everywhere|change (the )?role|temporary password)\b/)) return step('help', { topic: 'accounts' });
  if (has(text, /\b(settings?|rules?|policy|policies|fee|fees|window|cutoff|config\w*|limits?)\b/)) {
    return has(text, /\b(change|edit|update|how)\b/) ? step('help', { topic: 'change-rules' }) : step('a.settings');
  }
  if (has(text, /\b(numbers|stats|statistics|revenue|how many|today|total|totals|report|dashboard|overview)\b/)) return step('a.numbers');
  return null;
};

/** The step typed text points to for this role, or null. */
export const matchText = (raw, { role, now = new Date() }) => {
  const text = normalize(raw);
  if (!text) return null;
  if (GREETING.test(text)) return step('home');
  const hit = role === 'USER' ? matchPlayer(text, raw, now)
    : role === 'OWNER' ? matchOwner(text, now)
      : matchAdmin(text, raw, role);
  if (hit) return hit;
  if (has(text, /\b(help|support|faq|how|what is|explain)\b/)) return step('help');
  return null;
};
