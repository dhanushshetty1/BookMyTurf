// The assistant against a real database: the chat store, the HTTP endpoints (streamed and JSON)
// and the tools' privacy rules. Claude itself is replaced by a scripted fake.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test as nodeTest } from 'node:test';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET ||= 'chat-test-secret-chat-test-secret-0123456789';

const [{ default: prisma }, jwt, settings, repo, { createChatService }, { createFakeProvider }, { toolRegistry }, instance, { purgeOldChats }, { assistantOverview }] = await Promise.all([
  import('../src/core/config/db.js'),
  import('jsonwebtoken'),
  import('../src/core/config/platform-settings.js'),
  import('../src/modules/chat/chat.repo.js'),
  import('../src/modules/chat/chat.service.js'),
  import('../src/modules/chat/provider/fake.provider.js'),
  import('../src/modules/chat/tools/index.js'),
  import('../src/modules/chat/chat.instance.js'),
  import('../src/modules/chat/chat.retention.js'),
  import('../src/modules/chat/chat.stats.js'),
]);

const createdUserIds = new Set();
const createdTurfIds = new Set();
let server;
let base;

before(async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  const { default: app } = await import('../src/app.js');
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/chat`;
});

after(async () => {
  instance.useChatService(null);
  server?.close();
  settings.applyPlatformSettings({ chatEnabled: null });
  await prisma.turf.deleteMany({ where: { id: { in: [...createdTurfIds] } } });
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  await prisma.$disconnect();
});

const person = async (role = 'USER', label = role.toLowerCase()) => {
  const user = await prisma.user.create({ data: { name: `Chat ${label}`, email: `chat-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'x', role } });
  createdUserIds.add(user.id);
  return user;
};
const tokenFor = (user) => jwt.default.sign({ id: user.id, sv: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });

const serviceWith = (script) => createChatService({ provider: createFakeProvider(script), repo, tools: toolRegistry, nameOf: async () => 'Tester' });

/** The events of a Server-Sent Events body. */
const parseEvents = (body) => body.split('\n\n').filter((chunk) => chunk.startsWith('event:')).map((chunk) => {
  const [eventLine, dataLine] = chunk.split('\n');
  return { event: eventLine.slice(7), data: JSON.parse(dataLine.slice(6)) };
});

test('chat store: messages in order, private per account, lock, feedback, deleted with the account and when old', async () => {
  const owner = await person('USER', 'store');
  const stranger = await person('USER', 'stranger');
  const conv = await repo.createConversation({ userId: owner.id, role: 'USER', model: 'claude-opus-5-5', title: 'Hi' });
  await repo.appendMessages(conv.id, [{ role: 'user', content: 'hi', visibleText: 'hi' }, { role: 'system', content: 'note' }]);
  const [reply] = await repo.appendMessages(conv.id, [{ role: 'assistant', content: [{ type: 'text', text: 'Hello' }], visibleText: 'Hello', costUsd: 0.01, usage: { input: 10, output: 5 } }]);

  assert.deepEqual((await repo.loadMessages(conv.id)).map((m) => [m.seq, m.role]), [[0, 'user'], [1, 'system'], [2, 'assistant']]);
  assert.deepEqual((await repo.visibleMessages(conv.id)).map((m) => m.text), ['hi', 'Hello'], 'the app note is not shown');
  assert.equal(await repo.findConversation(conv.id, stranger.id), null);
  assert.equal(await repo.deleteConversation(conv.id, stranger.id), false);
  assert.equal(await repo.setFeedback(reply.id, stranger.id, 'DOWN'), false);
  assert.equal(await repo.setFeedback(reply.id, owner.id, 'DOWN'), true);
  const overview = await assistantOverview();
  const flagged = overview.notHelpful.find((f) => f.id === reply.id);
  assert.deepEqual([flagged.question, flagged.answer, flagged.role], ['hi', 'Hello', 'Player']);
  assert.equal(JSON.stringify(flagged).includes(owner.email), false, 'who asked is never shown');
  assert.equal(await repo.countUserTurnsSince(owner.id, new Date(Date.now() - 60_000)), 1);
  assert.ok(await repo.spendSince(new Date(Date.now() - 60_000)) >= 0.01);

  const now = new Date();
  assert.equal(await repo.lockConversation(conv.id, now, new Date(now.getTime() + 60_000)), true);
  assert.equal(await repo.lockConversation(conv.id, now, new Date(now.getTime() + 60_000)), false, 'held');
  assert.equal(await repo.lockConversation(conv.id, new Date(now.getTime() + 120_000), new Date(now.getTime() + 180_000)), true, 'a stale lock is taken over');
  await repo.unlockConversation(conv.id);

  // Old chats are purged; deleting the account deletes its chats.
  await prisma.chatConversation.update({ where: { id: conv.id }, data: { lastMessageAt: new Date('2020-01-01') } });
  assert.ok(await purgeOldChats(new Date()) >= 1);
  assert.equal(await prisma.chatMessage.count({ where: { conversationId: conv.id } }), 0);
  const again = await repo.createConversation({ userId: owner.id, role: 'USER', model: 'claude-opus-5-5', title: 'Again' });
  await prisma.user.delete({ where: { id: owner.id } });
  assert.equal(await prisma.chatConversation.count({ where: { id: again.id } }), 0);
});

test('HTTP: streamed reply (uncompressed), JSON reply, history, and refusals with codes', async () => {
  const player = await person('USER', 'http');
  const auth = { Authorization: `Bearer ${tokenFor(player)}`, 'Content-Type': 'application/json' };
  instance.useChatService(serviceWith([
    { text: 'Hello there, how can I help?' },
    { text: 'Second answer.' },
  ]));
  settings.applyPlatformSettings({ chatEnabled: 1 });

  const streamed = await fetch(`${base}/messages`, {
    method: 'POST', headers: { ...auth, Accept: 'text/event-stream', 'Accept-Encoding': 'gzip' }, body: JSON.stringify({ text: 'hello' }),
  });
  assert.equal(streamed.status, 200);
  assert.match(streamed.headers.get('content-type'), /^text\/event-stream/);
  assert.equal(streamed.headers.get('content-encoding'), null, 'streams are never compressed');
  const events = parseEvents(await streamed.text());
  assert.deepEqual([events[0].event, events.at(-1).event], ['start', 'done']);
  assert.equal(events.filter((e) => e.event === 'text').map((e) => e.data.delta).join(''), 'Hello there, how can I help?');
  const { conversationId } = events[0].data;

  const plain = await fetch(`${base}/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ conversationId, text: 'again' }) });
  assert.equal(plain.status, 200);
  const body = await plain.json();
  assert.equal(body.conversationId, conversationId);
  assert.equal(body.text, 'Second answer.');

  const history = await (await fetch(`${base}/conversations/${conversationId}`, { headers: auth })).json();
  assert.deepEqual(history.messages.map((m) => [m.role, m.text]), [['user', 'hello'], ['assistant', 'Hello there, how can I help?'], ['user', 'again'], ['assistant', 'Second answer.']]);
  const list = await (await fetch(`${base}/conversations`, { headers: auth })).json();
  assert.equal(list.conversations[0].id, conversationId);

  const stranger = await person('USER', 'peek');
  const peek = await fetch(`${base}/conversations/${conversationId}`, { headers: { Authorization: `Bearer ${tokenFor(stranger)}` } });
  assert.equal(peek.status, 404);

  settings.applyPlatformSettings({ chatEnabled: 0 });
  const off = await fetch(`${base}/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ text: 'hi' }) });
  assert.equal(off.status, 503);
  assert.equal((await off.json()).code, 'CHAT_OFF');
  const status = await (await fetch(`${base}/status`, { headers: auth })).json();
  assert.equal(status.enabled, false);
  settings.applyPlatformSettings({ chatEnabled: 1 });

  const bad = await fetch(`${base}/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ text: '' }) });
  assert.equal(bad.status, 400);
  const anonymous = await fetch(`${base}/status`);
  assert.equal(anonymous.status, 401);
});

test('tools: a player sees only their own bookings; owners never get discouraging numbers', async () => {
  const owner = await person('OWNER', 'owner');
  const alice = await person('USER', 'alice');
  const bob = await person('USER', 'bob');
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Chat Arena', location: 'Testpur', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type: 'FOOTBALL', pricePerHour: 1000, images: [] } });
  const start = new Date(Date.now() + 48 * 3_600_000);
  const end = new Date(start.getTime() + 3_600_000);
  const window = await prisma.capacityWindow.create({ data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end } });
  const slot = await prisma.slot.create({ data: { courtId: court.id, capacityWindowId: window.id, startTimeUTC: start, endTimeUTC: end, status: 'BOOKED' } });
  const booking = await prisma.booking.create({ data: { userId: alice.id, turfId: turf.id, courtId: court.id, slotId: slot.id, totalAmount: 1000, bookingStatus: 'CONFIRMED', paymentStatus: 'SUCCESS', bookingCode: 'CHAT01' } });

  const as = (user) => ({ user: { id: user.id, role: user.role }, now: new Date(), cards: [] });
  const run = async (name, input, ctx) => toolRegistry.run({ name, input }, ctx);

  const mine = JSON.parse((await run('my_bookings', { which: 'upcoming' }, as(alice))).content);
  assert.deepEqual(mine.games.map((g) => g.code), ['CHAT01']);
  const theirs = JSON.parse((await run('my_bookings', { which: 'upcoming' }, as(bob))).content);
  assert.deepEqual(theirs.games, []);
  const preview = await run('cancellation_preview', { bookingId: booking.id }, as(bob));
  assert.deepEqual([preview.isError, preview.content], [true, 'Booking not found']);
  const card = await run('show_action_card', { kind: 'MY_BOOKINGS', bookingId: booking.id }, as(bob));
  assert.equal(card.isError, true, 'no button to someone else\'s booking');

  const today = JSON.parse((await run('owner_today', {}, as(owner))).content);
  assert.deepEqual(Object.keys(today).sort(), ['date', 'last7Days', 'schedule', 'today']);
  const bookings = JSON.parse((await run('owner_bookings', {}, as(owner))).content);
  assert.equal(bookings.games[0].code, 'CHAT01');
  const shapes = JSON.stringify([today, bookings, JSON.parse((await run('owner_venues', {}, as(owner))).content)]);
  assert.doesNotMatch(shapes, /occupancy|percentBooked|slotsLeft|unsold|online(Share|Revenue|Split)|vsLastWeek|change%/i);
  assert.doesNotMatch(shapes, /@example\.test|phone/i, 'owner tools leave contact details on the Bookings screen');
});
