// The tap-first menu: role checks, error screens, help text rules, and a walk through every
// option for each role against a real database.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test as nodeTest } from 'node:test';

const dbTest = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);
const test = nodeTest;

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET ||= 'chat-test-secret-chat-test-secret-0123456789';

const [{ default: prisma }, jwt, { createMenu, MENU_STEPS }, { HELP_TOPICS }, { toolRegistry }, time] = await Promise.all([
  import('../src/core/config/db.js'),
  import('jsonwebtoken'),
  import('../src/modules/chat/menu/menu.service.js'),
  import('../src/modules/chat/menu/menu.help.js'),
  import('../src/modules/chat/tools/index.js'),
  import('../src/modules/chat/chat.time.js'),
]);

const ROOT = path.resolve(import.meta.dirname, '../..');
const CARD_KINDS = new Set(['VENUE', 'SLOTS', 'VENUES', 'MY_BOOKINGS', 'LIVE_MATCH', 'OWNER_SECTION', 'ADMIN_SECTION']);

// ── Without a database ───────────────────────────────────────────────────────

const fakeTools = (answers) => ({
  call: async (name) => {
    const answer = answers[name];
    if (answer instanceof Error) throw answer;
    return answer;
  },
});
const player = { id: crypto.randomUUID(), role: 'USER', name: 'Asha Rao' };

test('menu: a step from another role, or with bad params, falls back to the main menu with a notice', async () => {
  const menu = createMenu({ tools: fakeTools({}) });
  const home = await menu.open(player, {});
  assert.match(home.text, /^Hi Asha!/);
  assert.equal(home.title, 'Assistant');
  assert.ok(home.options.length >= 6 && home.options.every((o) => o.kind === 'tile' && o.icon), 'the main menu is a set of tiles');

  const owner = await menu.open(player, { step: 'o.today' });
  assert.equal(owner.step, 'home');
  assert.match(owner.text, /isn't available for your account/);
  const unknown = await menu.open(player, { step: 'nope.step' });
  assert.equal(unknown.step, 'home');

  const expired = await menu.open(player, { step: 'p.booking', params: { bookingId: 'not-an-id' } });
  assert.match(expired.text, /expired/);
  const extra = await menu.open(player, { step: 'p.book', params: { sneaky: 'x' } });
  assert.match(extra.text, /expired/, 'unknown params are refused');
});

test('menu: typed text opens the matching step, or the main menu marked unmatched', async () => {
  const menu = createMenu({ tools: fakeTools({ my_offers: { offers: [], rewards: [] } }) });
  const offers = await menu.open(player, { text: 'Any offers for me?' });
  assert.deepEqual([offers.step, offers.matched, offers.title], ['p.offers', true, 'Offers']);
  const help = await menu.open(player, { text: 'how do refunds work' });
  assert.equal(help.step, 'help');
  const nothing = await menu.open(player, { text: 'qwerty zxcv' });
  assert.deepEqual([nothing.step, nothing.unmatched], ['home', true]);
  assert.match(nothing.text, /couldn't match/);
  assert.ok(nothing.options.length, 'the main menu tiles come with it');
  // A player typing an admin request never gets an admin screen.
  const admin = await menu.open(player, { text: 'show the activity log' });
  assert.ok(!admin.step.startsWith('a.'));
});

test('menu: lookup problems become a screen, never a crash', async () => {
  const gone = Object.assign(new Error('That booking was not found.'), { status: 404 });
  const broken = new Error('database down');
  const slow = Object.assign(new Error('Lookup timed out'), { timedOut: true });
  const id = crypto.randomUUID();
  const quiet = console.error;
  console.error = () => {};
  try {
    const notFound = await createMenu({ tools: fakeTools({ cancellation_preview: gone }) }).open(player, { step: 'p.cancelPreview', params: { bookingId: id } });
    assert.equal(notFound.text, 'That booking was not found.');
    assert.equal(notFound.failed, undefined);
    const failed = await createMenu({ tools: fakeTools({ my_offers: broken }) }).open(player, { step: 'p.offers' });
    assert.equal(failed.failed, true);
    assert.doesNotMatch(failed.text, /database/, 'internal errors are not shown');
    const timedOut = await createMenu({ tools: fakeTools({ my_offers: slow }) }).open(player, { step: 'p.offers' });
    assert.match(timedOut.text, /too long/);
  } finally {
    console.error = quiet;
  }
});

test('menu: refund preview words follow the amounts', async () => {
  const id = crypto.randomUUID();
  const open = (preview) => createMenu({ tools: fakeTools({ cancellation_preview: preview }) }).open(player, { step: 'p.cancelPreview', params: { bookingId: id } });
  assert.match((await open({ canCancel: true, paidOnline: 1000, refundPercent: 100, refundAmount: 1000 })).text, /full refund\*\* of Rs 1,000/);
  assert.match((await open({ canCancel: true, paidOnline: 1000, refundPercent: 50, refundAmount: 500 })).text, /Rs 500\*\* of the Rs 1,000 you paid \(50%\)/);
  assert.match((await open({ canCancel: true, paidOnline: 1000, refundPercent: 0, refundAmount: 0 })).text, /no refund/);
  assert.match((await open({ canCancel: true, paidOnline: 0, refundPercent: 0, refundAmount: 0 })).text, /just frees the slot/);
  assert.match((await open({ canCancel: false, reason: 'Cancelling closes 30 minutes before the game' })).text, /^Cancelling closes/);
});

test('menu steps: unique names, and every role has a home and help', () => {
  assert.equal(new Set(MENU_STEPS.map((s) => s.name)).size, MENU_STEPS.length);
  for (const name of ['home', 'help']) assert.deepEqual(MENU_STEPS.find((s) => s.name === name).roles.sort(), ['ADMIN', 'OWNER', 'SUPER_ADMIN', 'USER']);
});

test('help topics: every number comes from live settings, and the code they describe exists', () => {
  // Rendered with settings that contain no digits, a topic must contain no digits at all.
  const live = {
    bookingWindowDays: 'WINDOW', platformFeePercent: 'FEE', refundPolicy: ['REFUND STEPS'],
    offerKinds: [{ label: 'KIND', how: 'HOW' }], whatOwnersMayOffer: [{ label: 'KIND', allowed: true, maxPercent: 'PCT', maxRupeesOff: 'CAP' }],
  };
  for (const topic of HELP_TOPICS) {
    const text = topic.text(live);
    assert.ok(text.length > 40, `${topic.key} says something`);
    assert.doesNotMatch(text.replace(/Rs (CAP|PCT)/g, ''), /\d/, `${topic.key} must not hard-code numbers: use the live settings`);
    assert.ok(topic.covers.length, `${topic.key} lists the code it describes`);
    assert.match(topic.reviewed, /^\d{4}-\d{2}-\d{2}$/, `${topic.key} says when it was last reviewed`);
    for (const file of topic.covers) assert.ok(fs.existsSync(path.join(ROOT, file)), `${topic.key} covers a missing path: ${file}`);
  }
  assert.equal(new Set(HELP_TOPICS.map((t) => t.key)).size, HELP_TOPICS.length);
});

// ── With a database: walk every option ───────────────────────────────────────

const createdUserIds = new Set();
const createdTurfIds = new Set();
let fixture;
let server;
let base;

const person = async (role, label) => {
  const user = await prisma.user.create({ data: { name: `Menu ${label}`, email: `menu-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'x', role } });
  createdUserIds.add(user.id);
  return user;
};

before(async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  const [playerUser, other, owner, emptyOwner, staff, boss] = await Promise.all([
    person('USER', 'player'), person('USER', 'other'), person('OWNER', 'owner'), person('OWNER', 'empty-owner'), person('ADMIN', 'staff'), person('SUPER_ADMIN', 'boss'),
  ]);
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: `Menu Arena ${crypto.randomUUID().slice(0, 6)}`, location: 'Menupur', facilities: ['Parking'], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type: 'FOOTBALL', pricePerHour: 1000, images: [] } });
  const tomorrow = time.istDate(new Date(Date.now() + 86_400_000));
  const slots = [];
  for (const hour of [7, 18, 19, 22]) {
    const start = time.istToUtc(tomorrow, hour * 60);
    const end = new Date(start.getTime() + 3_600_000);
    const window = await prisma.capacityWindow.create({ data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end } });
    slots.push(await prisma.slot.create({ data: { courtId: court.id, capacityWindowId: window.id, startTimeUTC: start, endTimeUTC: end, status: hour === 19 ? 'BOOKED' : 'AVAILABLE' } }));
  }
  const booking = await prisma.booking.create({ data: { userId: playerUser.id, turfId: turf.id, courtId: court.id, slotId: slots[2].id, totalAmount: 1000, bookingStatus: 'CONFIRMED', paymentStatus: 'SUCCESS', bookingCode: `MN${crypto.randomUUID().slice(0, 4).toUpperCase()}` } });
  fixture = { player: playerUser, other, owner, emptyOwner, staff, boss, turf, court, booking, tomorrow };

  const { default: app } = await import('../src/app.js');
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/chat`;
});

after(async () => {
  server?.close();
  if (process.env.TEST_DATABASE_URL) {
    await prisma.booking.deleteMany({ where: { turfId: { in: [...createdTurfIds] } } });
    await prisma.turf.deleteMany({ where: { id: { in: [...createdTurfIds] } } });
    await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  }
  await prisma.$disconnect();
});

const SAMPLE_INPUT = { search: 'Menu', customer: 'Menu', code: 'ZZZZZZ' };

/** Opens every option reachable from the main menu (and every text box with a sample) for one account. */
const walk = async (user, limit = 250) => {
  // Other venues in the test database are skipped, so the walk stays on this test's data.
  const follow = (tap) => !tap.params?.turfId || tap.params.turfId === fixture.turf.id;
  const menu = createMenu({ tools: toolRegistry });
  const allowed = new Map(MENU_STEPS.map((s) => [s.name, s.roles]));
  const seen = new Set();
  const queue = [{ step: 'home', params: {} }];
  const screens = [];
  while (queue.length && screens.length < limit) {
    const tap = queue.shift();
    const key = JSON.stringify(tap);
    if (seen.has(key)) continue;
    seen.add(key);
    const s = await menu.open(user, tap);
    screens.push({ tap, screen: s });
    assert.equal(s.step, tap.step, `${tap.step} ${JSON.stringify(tap.params)} opened (got: ${s.text})`);
    assert.ok(!s.failed, `${tap.step} did not fail: ${s.text}`);
    assert.ok(s.text?.trim(), `${tap.step} says something`);
    assert.ok(s.title?.trim(), `${tap.step} has a title`);
    for (const card of s.cards) assert.ok(CARD_KINDS.has(card.kind) && card.title, `${tap.step} has a valid card`);
    // The apps key buttons by label, step and params: no two may be the same.
    const keys = s.options.map((o) => `${o.label}-${o.step}-${JSON.stringify(o.params)}`);
    assert.equal(new Set(keys).size, keys.length, `${tap.step} has no duplicate buttons`);
    for (const o of s.options) {
      assert.ok(allowed.get(o.step)?.includes(user.role), `${tap.step} offers ${o.step}, which a ${user.role} may open`);
      if (follow(o)) queue.push({ step: o.step, params: o.params });
    }
    if (s.input) {
      assert.ok(allowed.get(s.input.step)?.includes(user.role));
      queue.push({ step: s.input.step, params: { ...s.input.params, [s.input.param]: SAMPLE_INPUT[s.input.param] ?? 'Menu' } });
    }
  }
  return screens;
};

const textOf = (screens) => screens.map((s) => `${s.screen.text}\n${s.screen.options.map((o) => o.label).join('\n')}`).join('\n');

dbTest('menu walk: a player can reach every option, book from a slot card, and see their own booking', async () => {
  const screens = await walk(fixture.player);
  const steps = new Set(screens.map((s) => s.tap.step));
  for (const step of ['p.book', 'p.venues', 'p.slots', 'p.bookings', 'p.booking', 'p.cancelPreview', 'p.refunds', 'p.offers', 'p.venue', 'p.venueOffers', 'p.live', 'p.watch', 'help']) {
    assert.ok(steps.has(step), `the walk reached ${step}`);
  }
  const slotCards = screens.flatMap((s) => s.screen.cards).filter((c) => c.kind === 'SLOTS');
  assert.ok(slotCards.some((c) => c.params.turfId === fixture.turf.id), 'free slots come with booking cards');
  const evening = screens.find((s) => s.tap.step === 'p.slots' && s.tap.params.turfId === fixture.turf.id && s.tap.params.date === fixture.tomorrow && s.tap.params.part === 'evening');
  assert.ok(evening, 'the walk asked for tomorrow evening');
  assert.match(evening.screen.text, /6:00 PM/);
  assert.doesNotMatch(evening.screen.text, /7:00 PM – 8:00 PM/, 'a booked slot is not offered');
  const mine = screens.find((s) => s.tap.step === 'p.booking');
  assert.match(mine.screen.text, new RegExp(fixture.booking.bookingCode));
  const wrongCode = screens.find((s) => s.tap.step === 'p.watch');
  assert.match(wrongCode.screen.text, /No match has this code/);
});

dbTest('menu privacy: a player cannot open someone else\'s booking', async () => {
  const menu = createMenu({ tools: toolRegistry });
  const s = await menu.open(fixture.other, { step: 'p.booking', params: { bookingId: fixture.booking.id } });
  assert.match(s.text, /not found/);
  assert.doesNotMatch(s.text, new RegExp(fixture.booking.bookingCode));
  const preview = await menu.open(fixture.other, { step: 'p.cancelPreview', params: { bookingId: fixture.booking.id } });
  assert.match(preview.text, /not found/i);
});

dbTest('menu walk: owners see only positive or neutral numbers; an owner without venues is guided', async () => {
  const screens = await walk(fixture.owner);
  const text = textOf(screens);
  assert.match(text, /Menu player/, 'their bookings show up');
  assert.doesNotMatch(text, /occupancy|occupied|unsold|slots left|% (of|full|booked)\b|online vs|walk-in share|last week|week-over-week|down \d|fewer/i);
  const empty = await createMenu({ tools: toolRegistry }).open(fixture.emptyOwner, { step: 'o.today' });
  assert.match(empty.text, /haven't added a venue yet/);
  assert.equal(empty.cards[0].params.section, 'venues');
});

dbTest('menu walk: staff admins have no activity log; the super admin does', async () => {
  const staff = textOf(await walk(fixture.staff, 120));
  assert.doesNotMatch(staff, /Activity log/);
  const boss = await walk(fixture.boss, 160);
  assert.ok(boss.some((s) => s.tap.step === 'a.activity'));
  const blocked = await createMenu({ tools: toolRegistry }).open(fixture.staff, { step: 'a.activity' });
  assert.equal(blocked.step, 'home');
});

dbTest('menu over HTTP: login needed, input checked, no AI needed', async () => {
  const token = jwt.default.sign({ id: fixture.player.id, sv: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const post = (body, auth = true) => fetch(`${base}/menu`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  assert.equal((await post({ step: 'home' }, false)).status, 401);
  assert.equal((await post({ step: 'DROP TABLE' })).status, 400);
  assert.equal((await post({ step: 'home', params: {}, extra: 1 })).status, 400);
  assert.equal((await post({ step: 'home', text: 'hi' })).status, 400, 'a tap or text, not both');
  assert.equal((await post({ text: '   ' })).status, 400);
  const typed = await (await post({ text: 'my bookings' })).json();
  assert.deepEqual([typed.step, typed.matched], ['p.bookings', true]);
  const res = await post({ step: 'p.bookings', params: { which: 'upcoming' } });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.options.some((o) => o.step === 'p.booking'));

  const status = await (await fetch(`${base}/status`, { headers: { Authorization: `Bearer ${token}` } })).json();
  assert.equal(status.menu, true, 'the menu is on even without an AI key');
});
