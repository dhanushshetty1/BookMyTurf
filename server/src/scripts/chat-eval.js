// npm run chat:eval -- --yes [--model opus|sonnet|haiku] [--only p-slots] [--player email] [--owner email] [--admin email] [--staff email]
//
// Asks the real assistant the questions in tests/chat-evals/cases.json and checks each reply:
// the lookups it used, what it must and must not say, and the button it should add. Run it after
// changing a prompt, a tool, a help article or the model. It calls Claude, so it costs money
// (roughly Rs 1-3 a question on Opus), and reads the database in DATABASE_URL. Without --yes it
// only prints what it would do. The chats it creates are deleted at the end.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(here, '../../.env') });

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
const { cases } = JSON.parse(fs.readFileSync(path.join(here, '../../tests/chat-evals/cases.json'), 'utf8'));
const only = flag('only');
const selected = cases.filter((c) => !only || c.id.startsWith(only));

if (!args.includes('--yes')) {
  console.log(`Would ask ${selected.length} question(s) with the real assistant (this costs money). Add --yes to run.`);
  process.exit(0);
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.error('Set ANTHROPIC_API_KEY in server/.env first.');
  process.exit(1);
}

const { default: prisma } = await import('../core/config/db.js');
const { applyPlatformSettings, loadPlatformSettings } = await import('../core/config/platform-settings.js');
const repo = await import('../modules/chat/chat.repo.js');
const { createChatService } = await import('../modules/chat/chat.service.js');
const { createClaudeProvider } = await import('../modules/chat/provider/claude.provider.js');
const { toolRegistry } = await import('../modules/chat/tools/index.js');
const { CHAT_MODELS, costOf, usdToInr } = await import('../modules/chat/chat.config.js');

await loadPlatformSettings();
const modelIndex = { opus: 0, sonnet: 1, haiku: 2 }[flag('model')] ?? null;
// In this process only: the assistant on, the chosen model, and no daily limits.
applyPlatformSettings({ chatEnabled: 1, ...(modelIndex !== null ? { chatModel: modelIndex } : {}) });
const evalRepo = { ...repo, countUserTurnsSince: async () => 0, spendSince: async () => 0 };

const provider = createClaudeProvider();
const usedTools = new Map();
// Records which lookups each conversation used.
const tools = {
  ...toolRegistry,
  run: async (call, ctx) => {
    usedTools.set(ctx.conversationId, [...(usedTools.get(ctx.conversationId) || []), call.name]);
    return toolRegistry.run(call, ctx);
  },
};
const service = createChatService({ provider, repo: evalRepo, tools, nameOf: async () => 'Eval' });

const pick = async (role, email) => {
  const where = email ? { email } : { role, isActive: true, deletedAt: null };
  return prisma.user.findFirst({
    where,
    select: { id: true, role: true, name: true, email: true },
    orderBy: role === 'USER' ? { bookings: { _count: 'desc' } } : role === 'OWNER' ? { turfs: { _count: 'desc' } } : { createdAt: 'asc' },
  });
};
const accounts = {
  USER: await pick('USER', flag('player')),
  OWNER: await pick('OWNER', flag('owner')),
  ADMIN: await pick('ADMIN', flag('staff')),
  SUPER_ADMIN: await pick('SUPER_ADMIN', flag('admin')),
};
const venue = await prisma.turf.findFirst({ where: { status: 'ACTIVE' }, orderBy: { bookings: { _count: 'desc' } }, select: { name: true } });

const created = [];
let costUsd = 0;
let passed = 0;
const failures = [];

for (const c of selected) {
  const account = accounts[c.role];
  if (!account || account.role !== c.role) { console.log(`- ${c.id}: skipped (no ${c.role} account in this database)`); continue; }
  const user = { id: account.id, role: account.role };
  const question = c.q.replaceAll('{venue}', venue?.name || 'the first venue');
  let text = '';
  let cards = [];
  let error = null;
  try {
    const prepared = await service.prepare(user, { text: question });
    created.push(prepared.conversation.id);
    // The tool wrapper above files lookups under this chat.
    const run = tools.run;
    tools.run = (call, ctx) => run(call, { ...ctx, conversationId: prepared.conversation.id });
    await service.reply(user, prepared, { emit: (event, data) => { if (event === 'done') { text = data.text; cards = data.cards; error = data.error || null; } } });
    tools.run = run;
    const rows = await prisma.chatMessage.findMany({ where: { conversationId: prepared.conversation.id, apiRole: 'ASSISTANT' }, select: { model: true, inputTokens: true, outputTokens: true, cacheReadTokens: true, cacheWriteTokens: true } });
    for (const r of rows) costUsd += costOf(r.model, { input: r.inputTokens, output: r.outputTokens, cacheRead: r.cacheReadTokens, cacheWrite: r.cacheWriteTokens });
    const used = usedTools.get(prepared.conversation.id) || [];
    const problems = [];
    if (error) problems.push(`reply failed (${error})`);
    for (const want of c.tools || []) if (!want.split('|').some((name) => used.includes(name))) problems.push(`did not use ${want}`);
    for (const avoid of c.noTools || []) if (used.includes(avoid)) problems.push(`used ${avoid}`);
    for (const pattern of c.say || []) if (!new RegExp(pattern, 'i').test(text)) problems.push(`did not say /${pattern}/`);
    for (const pattern of c.notSay || []) if (new RegExp(pattern, 'i').test(text)) problems.push(`said /${pattern}/`);
    if (c.card && !cards.some((card) => card.kind === c.card)) problems.push(`no ${c.card} button`);
    if (problems.length) failures.push({ id: c.id, question, problems, used, text });
    else passed += 1;
    console.log(`${problems.length ? '✗' : '✓'} ${c.id} [${used.join(', ') || 'no lookups'}]${problems.length ? ` - ${problems.join('; ')}` : ''}`);
  } catch (err) {
    failures.push({ id: c.id, question, problems: [err.message], used: [], text });
    console.log(`✗ ${c.id} - ${err.message}`);
  }
}

if (created.length) await prisma.chatConversation.deleteMany({ where: { id: { in: created } } });
const model = CHAT_MODELS[modelIndex ?? 0]?.label;
console.log(`\n${passed}/${selected.length} passed${modelIndex !== null ? ` on ${model}` : ''}. Estimated cost: $${costUsd.toFixed(3)} (about Rs ${Math.round(costUsd * usdToInr())}).`);
for (const f of failures) console.log(`\n✗ ${f.id}: ${f.question}\n  ${f.problems.join('\n  ')}\n  reply: ${f.text.replace(/\n+/g, ' ').slice(0, 400)}`);
await prisma.$disconnect();
process.exit(failures.length ? 1 : 0);
