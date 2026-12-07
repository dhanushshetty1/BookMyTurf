import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { z } from 'zod';
import { applyPlatformSettings, PLATFORM_SETTINGS } from '../src/core/config/platform-settings.js';
import { httpError } from '../src/core/utils/http-error.js';
import { CHAT_MODELS, LIMITS } from '../src/modules/chat/chat.config.js';
import { createChatService, repairHistory, REPLY_TEXT } from '../src/modules/chat/chat.service.js';
import { loadKnowledge, parseArticle, systemFor, turnNote } from '../src/modules/chat/chat.prompts.js';
import { createFakeProvider } from '../src/modules/chat/provider/fake.provider.js';
import { ProviderError } from '../src/modules/chat/provider/claude.provider.js';
import { createToolRegistry, defineTool } from '../src/modules/chat/tools/registry.js';
import { ALL_TOOLS, toolRegistry } from '../src/modules/chat/tools/index.js';
import { sendMessageSchema, feedbackSchema } from '../src/modules/chat/chat.validation.js';
import { createMemoryChatRepo } from './helpers/chat-memory-repo.js';

const EVERYONE = ['USER', 'OWNER', 'ADMIN', 'SUPER_ADMIN'];
const player = { id: 'player-1', role: 'USER' };
const otherPlayer = { id: 'player-2', role: 'USER' };
const FIXED_NOW = new Date('2026-12-03T12:35:00Z'); // 6:05 PM IST

// Tools for tests: one that echoes its input, one that fails, one meant for people, one owner-only.
const testTools = (seen = []) => createToolRegistry([
  defineTool({ name: 'echo', description: 'Echo', roles: EVERYONE, status: 'Echoing…', input: z.object({ q: z.string() }), run: async (input, ctx) => { seen.push({ input, user: ctx.user.id }); return { echoed: input.q }; } }),
  defineTool({ name: 'boom', description: 'Breaks', roles: EVERYONE, input: z.object({}), run: async () => { throw new Error('database exploded'); } }),
  defineTool({ name: 'missing', description: 'Not found', roles: EVERYONE, input: z.object({}), run: async () => { throw httpError(404, 'Booking not found'); } }),
  defineTool({ name: 'owner_only', description: 'Owner', roles: ['OWNER'], input: z.object({}), run: async () => ({ secret: true }) }),
  defineTool({ name: 'card', description: 'Card', roles: EVERYONE, input: z.object({}), run: async (_i, ctx) => { ctx.cards.push({ kind: 'VENUE', title: 'Green Field', subtitle: null, params: { turfId: 't1' } }); return { ok: true }; } }),
]);

const setup = ({ script = [], tools = testTools(), provider } = {}) => {
  const repo = createMemoryChatRepo();
  const fake = provider === undefined ? createFakeProvider(script) : provider;
  const service = createChatService({ provider: fake, repo, tools, now: () => FIXED_NOW, nameOf: async () => 'Asha Rao' });
  return { repo, provider: fake, service };
};

/** Sends one message and collects what the app would receive. */
const send = async (service, user, text, { conversationId = null, signal = null } = {}) => {
  const events = [];
  const prepared = await service.prepare(user, { conversationId, text });
  await service.reply(user, prepared, { emit: (event, data) => events.push({ event, data }), signal });
  const done = events.find((e) => e.event === 'done')?.data;
  return { events, done, conversationId: prepared.conversation.id, streamed: events.filter((e) => e.event === 'text').map((e) => e.data.delta).join('') };
};

const rolesOf = (repo, conversationId) => repo.messages.filter((m) => m.conversationId === conversationId).sort((a, b) => a.seq - b.seq).map((m) => m.role);

afterEach(() => {
  applyPlatformSettings({ chatEnabled: null, chatMessagesPerUserPerDay: null, chatDailyBudgetRs: null, chatModel: null });
});

// ── The reply loop ──────────────────────────────────────────────────────────────

test('a plain answer streams, is saved after the person\'s text and the time note, and matches what was shown', async () => {
  const { service, repo, provider } = setup({ script: [{ text: 'Hi Asha! How can I help?' }] });
  const { events, done, conversationId, streamed } = await send(service, player, 'hello');
  assert.equal(events[0].event, 'start');
  assert.equal(streamed, 'Hi Asha! How can I help?');
  assert.equal(done.text, 'Hi Asha! How can I help?');
  assert.ok(done.messageId);
  assert.deepEqual(rolesOf(repo, conversationId), ['user', 'system', 'assistant']);
  const request = provider.calls[0];
  assert.equal(request.model, CHAT_MODELS[0].id, 'new chats use the chosen model');
  assert.deepEqual(request.messages.map((m) => m.role), ['user', 'system']);
  assert.match(request.messages[1].content, /Thursday 3 December 2026, 6:05 PM India time/);
  assert.match(request.messages[1].content, /signed in as Asha, a player/);
  assert.equal(repo.conversations.get(conversationId).replyingUntil, null, 'the lock is released');
});

test('lookups run as the signed-in account, in parallel, with all results in one message', async () => {
  const seen = [];
  const { service, repo, provider } = setup({
    tools: testTools(seen),
    script: [
      { text: 'Let me check.', toolUses: [{ name: 'echo', input: { q: 'a' } }, { name: 'echo', input: { q: 'b', userId: 'someone-else' } }] },
      { text: 'Both checked.' },
    ],
  });
  const { events, done, conversationId } = await send(service, player, 'check two things');
  assert.deepEqual(seen.map((s) => s.user), ['player-1', 'player-1']);
  assert.deepEqual(seen[1].input, { q: 'b' }, 'unknown input fields (like a user id) never reach a tool');
  const second = provider.calls[1].messages;
  const results = second.at(-1);
  assert.equal(results.role, 'user');
  assert.equal(results.content.length, 2, 'both results in one message');
  assert.deepEqual(results.content.map((r) => JSON.parse(r.content).echoed), ['a', 'b']);
  assert.ok(events.some((e) => e.event === 'status' && e.data.text === 'Echoing…'));
  assert.equal(done.text, 'Let me check.\n\nBoth checked.', 'text from each round is kept, separated');
  assert.deepEqual(rolesOf(repo, conversationId), ['user', 'system', 'assistant', 'user', 'assistant']);
  const final = repo.messages.find((m) => m.id === done.messageId);
  assert.deepEqual(final.toolNames, ['echo']);
});

test('failing, missing, unknown and other-role lookups come back as errors Claude can explain', async () => {
  const { service, provider } = setup({
    script: [
      { toolUses: [{ name: 'boom' }, { name: 'missing' }, { name: 'nope' }, { name: 'owner_only' }, { name: 'echo', input: { q: 5 } }] },
      { text: 'Some of that could not be checked.' },
    ],
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    await send(service, player, 'do everything');
  } finally {
    console.error = originalError;
  }
  const results = provider.calls[1].messages.at(-1).content;
  assert.ok(results.every((r) => r.is_error));
  assert.match(results[0].content, /could not be checked|failed/i);
  assert.doesNotMatch(results[0].content, /database exploded/, 'internal errors are not passed to the model');
  assert.equal(results[1].content, 'Booking not found');
  assert.match(results[2].content, /no lookup called "nope"/);
  assert.match(results[3].content, /no lookup called "owner_only"/, 'a player cannot run an owner tool');
  assert.match(results[4].content, /not valid/);
});

test('slow lookups time out', async () => {
  const before = LIMITS.toolTimeoutMs;
  LIMITS.toolTimeoutMs = 20;
  try {
    const tools = createToolRegistry([defineTool({ name: 'slow', description: 'Slow', roles: EVERYONE, input: z.object({}), run: () => new Promise((r) => setTimeout(r, 200)) })]);
    const out = await tools.run({ name: 'slow', input: {} }, { user: player, cards: [] });
    assert.equal(out.isError, true);
    assert.match(out.content, /took too long/);
  } finally {
    LIMITS.toolTimeoutMs = before;
  }
});

test('after the last lookup round the model must answer (tool choice none)', async () => {
  const always = (request) => (request.toolChoice?.type === 'none' ? { text: 'Here is what I found.' } : { toolUses: [{ name: 'echo', input: { q: 'x' } }] });
  const { service, provider } = setup({ script: Array.from({ length: LIMITS.maxToolRounds + 1 }, () => always) });
  const { done } = await send(service, player, 'keep looking');
  assert.equal(provider.calls.length, LIMITS.maxToolRounds + 1);
  assert.equal(done.text, 'Here is what I found.');
});

test('buttons from lookups stream as cards and are saved with the reply', async () => {
  const { service, repo } = setup({ script: [{ toolUses: [{ name: 'card' }] }, { text: 'Tap below to book.' }] });
  const { events, done } = await send(service, player, 'book green field');
  assert.equal(events.filter((e) => e.event === 'card').length, 1);
  assert.equal(done.cards[0].title, 'Green Field');
  assert.equal(repo.messages.find((m) => m.id === done.messageId).cards[0].kind, 'VENUE');
});

test('a reply cut off by the length limit ends with an ellipsis', async () => {
  const { service } = setup({ script: [{ text: 'Here are the venues: one, two', stopReason: 'max_tokens' }] });
  const { done } = await send(service, player, 'list everything');
  assert.equal(done.text, 'Here are the venues: one, two…');
});

test('a lookup request cut off by the length limit is never run', async () => {
  const seen = [];
  const { service } = setup({ tools: testTools(seen), script: [{ toolUses: [{ name: 'echo', input: { q: 'half' } }], stopReason: 'max_tokens' }] });
  const { done } = await send(service, player, 'something huge');
  assert.equal(seen.length, 0);
  assert.equal(done.error, 'TRUNCATED');
  assert.equal(done.text, REPLY_TEXT.tooLong);
});

test('a declined request gets the polite fixed reply, also in the history', async () => {
  const { service, repo } = setup({ script: [{ text: 'Partial', stopReason: 'refusal' }] });
  const { done, conversationId } = await send(service, player, 'something off limits');
  assert.equal(done.text, REPLY_TEXT.refused);
  const last = repo.messages.filter((m) => m.conversationId === conversationId).at(-1);
  assert.equal(last.content, REPLY_TEXT.refused);
});

test('when Claude is busy the person gets a friendly retry message and the chat stays valid', async () => {
  const { service, repo } = setup({ script: [new ProviderError('busy', 'Claude is busy')] });
  const { done, conversationId } = await send(service, player, 'hello?');
  assert.equal(done.error, 'BUSY');
  assert.equal(done.text, REPLY_TEXT.busy);
  assert.deepEqual(rolesOf(repo, conversationId), ['user', 'system', 'assistant']);
  assert.equal(repo.conversations.get(conversationId).replyingUntil, null);
});

test('stopping mid-reply keeps what was shown and marks it stopped', async () => {
  const stop = new AbortController();
  const { service, repo } = setup({
    script: [(request) => { request.onText('Looking at'); stop.abort(); return new ProviderError('aborted', 'stopped'); }],
  });
  const { done, conversationId } = await send(service, player, 'find a slot', { signal: stop.signal });
  assert.equal(done.error, 'STOPPED');
  assert.equal(done.text, 'Looking at');
  const visible = await repo.visibleMessages(conversationId);
  assert.equal(visible.at(-1).stopped, true);
});

test('the next message replays the earlier turn exactly (history is only appended to)', async () => {
  const { service, provider } = setup({
    script: [
      { thinking: true, toolUses: [{ name: 'echo', input: { q: 'first' } }] },
      { text: 'First answer.' },
      { text: 'Second answer.' },
    ],
  });
  const first = await send(service, player, 'one');
  await send(service, player, 'two', { conversationId: first.conversationId });
  const turnOne = [...provider.calls[1].messages];
  const turnTwo = provider.calls[2].messages;
  assert.deepEqual(turnTwo.slice(0, turnOne.length), turnOne, 'everything Claude saw before is sent unchanged');
  assert.equal(turnTwo[0].role, 'user');
  assert.ok(turnTwo[2].content.some((b) => b.type === 'thinking'), 'thinking blocks are kept');
});

// ── Refusals before a reply starts ───────────────────────────────────────────────

const refusal = async (promise, status, code) => {
  await assert.rejects(promise, (error) => {
    assert.equal(error.status, status);
    assert.equal(error.publicCode, code);
    return true;
  });
};

test('assistant switched off, or not set up', async () => {
  const { service } = setup();
  applyPlatformSettings({ chatEnabled: 0 });
  await refusal(service.prepare(player, { text: 'hi' }), 503, 'CHAT_OFF');
  assert.equal((await service.status(player)).enabled, false);

  const notSetUp = setup({ provider: null }).service;
  applyPlatformSettings({ chatEnabled: 1 });
  await refusal(notSetUp.prepare(player, { text: 'hi' }), 503, 'CHAT_NOT_CONFIGURED');
  assert.deepEqual(await notSetUp.status(player).then((s) => [s.enabled, s.reason]), [false, 'NOT_CONFIGURED']);
});

test('daily limit per person, and the spend limit for everyone', async () => {
  applyPlatformSettings({ chatMessagesPerUserPerDay: 1 });
  const { service } = setup({ script: [{ text: 'One.', usage: { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 } }, { text: 'Other.' }] });
  await send(service, player, 'first');
  await refusal(service.prepare(player, { text: 'second' }), 429, 'CHAT_DAILY_LIMIT');
  assert.equal((await service.status(player)).remainingToday, 0);

  applyPlatformSettings({ chatMessagesPerUserPerDay: 10, chatDailyBudgetRs: 100 });
  // One million input tokens on Opus is about $4 ≈ Rs 360, past the Rs 100 limit.
  await refusal(service.prepare(otherPlayer, { text: 'hi' }), 503, 'CHAT_RESTING');
  applyPlatformSettings({ chatDailyBudgetRs: 0 });
  await service.prepare(otherPlayer, { text: 'hi' });
});

test('chats are private, locked while replying, read-only after a role change, and full after the turn limit', async () => {
  const { service, repo } = setup({ script: [{ text: 'Hi.' }] });
  const { conversationId } = await send(service, player, 'hello');

  await refusal(service.prepare(otherPlayer, { conversationId, text: 'peek' }), 404, 'CHAT_NOT_FOUND');
  await refusal(service.getConversation(otherPlayer, conversationId), 404, 'CHAT_NOT_FOUND');
  await refusal(service.deleteConversation(otherPlayer, conversationId), 404, 'CHAT_NOT_FOUND');

  await service.prepare(player, { conversationId, text: 'first tab' });
  await refusal(service.prepare(player, { conversationId, text: 'second tab' }), 409, 'CHAT_BUSY');
  await repo.unlockConversation(conversationId);

  const asOwner = { ...player, role: 'OWNER' };
  await refusal(service.prepare(asOwner, { conversationId, text: 'now an owner' }), 409, 'CHAT_READ_ONLY');
  assert.equal((await service.getConversation(asOwner, conversationId)).readOnlyReason, 'ROLE_CHANGED');

  const max = LIMITS.maxTurnsPerConversation;
  LIMITS.maxTurnsPerConversation = 1;
  try {
    await refusal(service.prepare(player, { conversationId, text: 'again' }), 409, 'CHAT_FULL');
  } finally {
    LIMITS.maxTurnsPerConversation = max;
  }
});

test('empty and over-long messages are refused', async () => {
  const { service } = setup();
  await refusal(service.prepare(player, { text: '   ' }), 400, 'CHAT_EMPTY');
  await refusal(service.prepare(player, { text: 'x'.repeat(LIMITS.maxInputChars + 1) }), 400, 'CHAT_TOO_LONG');
  assert.equal(sendMessageSchema.safeParse({ body: { text: 'x'.repeat(LIMITS.maxInputChars + 1) } }).success, false);
  assert.equal(sendMessageSchema.safeParse({ body: { text: 'hi', userId: 'x' } }).success, false, 'unknown fields are refused');
  assert.equal(feedbackSchema.safeParse({ params: { id: crypto.randomUUID() }, body: { feedback: 'UP' } }).success, true);
});

test('feedback only on your own replies', async () => {
  const { service } = setup({ script: [{ text: 'Hi.' }] });
  const { done } = await send(service, player, 'hello');
  assert.deepEqual(await service.setFeedback(player, done.messageId, 'DOWN'), { feedback: 'DOWN' });
  await refusal(service.setFeedback(otherPlayer, done.messageId, 'UP'), 404, 'CHAT_NOT_FOUND');
});

// ── History repair ──────────────────────────────────────────────────────────────

test('history left half-finished by a crash is closed before it is sent again', () => {
  const tool = { type: 'tool_use', id: 't1', name: 'echo', input: {} };
  assert.deepEqual(repairHistory([
    { role: 'user', content: 'a' }, { role: 'system', content: 'note' },
    { role: 'user', content: 'b' }, { role: 'system', content: 'note' },
  ]).map((m) => m.role), ['user', 'system', 'assistant', 'user', 'system', 'assistant']);

  const repaired = repairHistory([{ role: 'user', content: 'a' }, { role: 'system', content: 'n' }, { role: 'assistant', content: [tool] }]);
  assert.deepEqual(repaired.map((m) => m.role), ['user', 'system', 'assistant', 'user', 'assistant']);
  assert.equal(repaired[3].content[0].tool_use_id, 't1');

  const healthy = [
    { role: 'user', content: 'a' }, { role: 'system', content: 'n' }, { role: 'assistant', content: [tool] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: '{}' }] }, { role: 'assistant', content: 'done' },
  ];
  assert.deepEqual(repairHistory(healthy), healthy, 'a healthy history is unchanged');
});

// ── Tools, prompts and knowledge ─────────────────────────────────────────────────

test('each role gets only its own tools, in a stable order', () => {
  const names = (role) => toolRegistry.definitions(role).map((d) => d.name);
  assert.ok(names('USER').includes('check_availability'));
  assert.ok(!names('USER').some((n) => n.startsWith('owner_') || n.startsWith('admin_')));
  assert.ok(!names('OWNER').some((n) => n.startsWith('admin_') || ['my_bookings', 'check_availability'].includes(n)));
  assert.ok(names('ADMIN').includes('admin_payments'));
  assert.ok(!names('ADMIN').includes('admin_activity'), 'the activity log is for the super admin');
  assert.ok(names('SUPER_ADMIN').includes('admin_activity'));
  for (const role of EVERYONE) {
    assert.ok(names(role).includes('get_policies') && names(role).includes('show_action_card'));
    assert.equal(JSON.stringify(toolRegistry.definitions(role)), JSON.stringify(toolRegistry.definitions(role)), 'definitions are deterministic');
  }
  assert.equal(new Set(ALL_TOOLS.map((t) => t.name)).size, ALL_TOOLS.length, 'tool names are unique');
  for (const tool of ALL_TOOLS) {
    assert.ok(tool.description.length > 30, `${tool.name} explains itself`);
    for (const role of tool.roles) assert.equal(toolRegistry.definitions(role).find((d) => d.name === tool.name).input_schema.additionalProperties, false);
  }
});

test('the system prompt holds no per-request data (so it caches) and the time note is separate', () => {
  for (const role of EVERYONE) {
    const blocks = systemFor(role);
    assert.deepEqual(blocks.at(-1).cache_control, { type: 'ephemeral' });
    assert.doesNotMatch(blocks.map((b) => b.text).join(''), /\b20\d\d-\d\d-\d\d\b/, 'no dates in the cached prompt');
  }
  assert.match(systemFor('OWNER')[2].text, /Owner: the Today screen/);
  assert.doesNotMatch(systemFor('USER')[2].text, /Admin: the dashboard/, 'players do not get admin help');
  assert.match(turnNote({ name: null, role: 'SUPER_ADMIN' }, FIXED_NOW), /a super admin/);
});

test('the model setting and the model list stay in step', () => {
  assert.equal(PLATFORM_SETTINGS.chatModel.choices.length, CHAT_MODELS.length);
  PLATFORM_SETTINGS.chatModel.choices.forEach((label, i) => assert.equal(label, CHAT_MODELS[i].label));
});

const repoRoot = path.resolve(import.meta.dirname, '..', '..');

test('help articles: each has a title and audience, covers files that exist, and no live numbers', () => {
  const articles = loadKnowledge();
  assert.ok(articles.length >= 10);
  for (const a of articles) {
    assert.ok(a.title && a.title !== a.file, `${a.file} has a title`);
    assert.ok(a.audience.length && a.audience.every((x) => ['player', 'owner', 'admin'].includes(x)), `${a.file} has a valid audience`);
    assert.ok(a.covers.length, `${a.file} lists the code it describes`);
    for (const covered of a.covers) assert.ok(fs.existsSync(path.join(repoRoot, covered)), `${a.file}: ${covered} exists (moved or renamed? update the article)`);
    // Prices, percents and durations change (admins set them): the assistant must look them up.
    assert.doesNotMatch(a.body, /(Rs\.?|₹)\s?\d|\d\s?%|\d+\s?(hours?|hrs?|minutes?|mins?|days?)\b/i, `${a.file} has no live numbers`);
  }
  for (const audience of ['player', 'owner', 'admin']) assert.ok(articles.some((a) => a.audience.includes(audience)));
  assert.deepEqual(parseArticle('---\ntitle: "X: y"\naudience: [player]\ncovers:\n  - a.js\n---\nBody').meta, { title: 'X: y', audience: ['player'], covers: ['a.js'] });
});

test('every service function the tools wrap still exists (a rename must update the tool too)', async () => {
  const wrapped = {
    '../src/modules/turf/turf.service.js': ['getAllTurfs', 'getTurfDetails'],
    '../src/modules/booking/booking.service.js': ['getMyBookingsPage', 'previewOwnCancellation', 'getOwnerBookings', 'getOwnerOverview'],
    '../src/modules/booking/booking.repo.js': ['calculateBookingAmount'],
    '../src/modules/offer/offer.service.js': ['listVenueOffers', 'listPlatformOffers', 'quote', 'listOwnerOffers', 'getOwnerRulesView', 'getRefundPolicyView'],
    '../src/modules/live-match/live-match.service.js': ['listMyMatches'],
    '../src/modules/admin/admin.service.js': ['getOverview', 'listAccounts', 'listBookings', 'listTurfs', 'listPayments', 'listActivity', 'getSettings'],
    '../src/modules/payment/refund-policy.js': ['getRefundSteps', 'describeRefundPolicy'],
  };
  for (const [file, names] of Object.entries(wrapped)) {
    const module = await import(file);
    for (const name of names) assert.equal(typeof module[name], 'function', `${file} still exports ${name}`);
  }
});

test('a test model (Gemini) is free, and its chats cannot continue on another engine', async () => {
  const gemini = { ...createFakeProvider([{ text: 'Hi from Gemini.', usage: { input: 5000, output: 900 } }]), name: 'gemini', model: 'gemini-3.5-flash-lite' };
  const { repo, service } = setup({ provider: gemini });
  const { conversationId } = await send(service, player, 'Hello');
  assert.equal(repo.conversations.get(conversationId).model, 'gemini-3.5-flash-lite', 'the chat records the model that answered');
  assert.equal(repo.messages.filter((m) => m.conversationId === conversationId).reduce((sum, m) => sum + (m.costUsd || 0), 0), 0, 'Gemini test chats cost nothing');

  const onClaude = createChatService({ provider: createFakeProvider([]), repo, tools: testTools(), now: () => FIXED_NOW });
  assert.equal((await onClaude.getConversation(player, conversationId)).readOnlyReason, 'ENGINE_CHANGED');
  await assert.rejects(onClaude.prepare(player, { conversationId, text: 'Again' }), (e) => e.publicCode === 'CHAT_ENGINE_CHANGED');
  assert.equal((await onClaude.listConversations(player)).conversations[0].readOnly, true);
});

test('status: the menu is always on; typing reports why it is off', async () => {
  const { service } = setup({ provider: null });
  const status = await service.status(player);
  assert.equal(status.menu, true);
  assert.equal(status.enabled, false);
  assert.equal(status.reason, 'NOT_CONFIGURED');
});

test('a refused key pauses typing for a while, so people get the menu instead of errors', async () => {
  const { service } = setup({ script: [new ProviderError('auth', 'bad key')] });
  const { done } = await send(service, player, 'hello?');
  assert.equal(done.error, 'AUTH');
  const status = await service.status(player);
  assert.deepEqual([status.enabled, status.reason, status.menu], [false, 'NOT_CONFIGURED', true]);
  await refusal(service.prepare(player, { text: 'again' }), 503, 'CHAT_NOT_CONFIGURED');
});
