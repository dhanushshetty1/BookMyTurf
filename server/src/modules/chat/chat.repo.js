// Chats and their messages in the database. Every read that takes an id from a request also takes
// the account id, so one person can never reach another's chat. Tests use an in-memory twin
// (tests/helpers/chat-memory-repo.js) with the same functions.
import prisma from '../../core/config/db.js';

const toEnum = { user: 'USER', assistant: 'ASSISTANT', system: 'SYSTEM' };
const fromEnum = { USER: 'user', ASSISTANT: 'assistant', SYSTEM: 'system' };

const conversationSummary = { id: true, title: true, role: true, model: true, createdAt: true, lastMessageAt: true };

export const findConversation = (id, userId) => prisma.chatConversation.findFirst({ where: { id, userId } });

export const createConversation = ({ userId, role, model, title }) => prisma.chatConversation.create({
  data: { userId, role, model, title },
});

/** An account's chats, most recent first; `before` (an ISO time) pages back. */
export const listConversations = (userId, { before = null, limit = 20 } = {}) => prisma.chatConversation.findMany({
  where: { userId, ...(before ? { lastMessageAt: { lt: new Date(before) } } : {}) },
  select: conversationSummary,
  orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
  take: limit,
});

export const deleteConversation = async (id, userId) => (await prisma.chatConversation.deleteMany({ where: { id, userId } })).count > 0;

/** The chat as Claude saw it, in order: { id, seq, role, content }. */
export const loadMessages = async (conversationId) => (await prisma.chatMessage.findMany({
  where: { conversationId },
  select: { id: true, seq: true, apiRole: true, content: true },
  orderBy: { seq: 'asc' },
})).map((m) => ({ id: m.id, seq: m.seq, role: fromEnum[m.apiRole], content: m.content }));

/**
 * Adds messages at the end of the chat, in one transaction, and returns them with their ids.
 * rows: [{ role, content, visibleText?, cards?, toolNames?, model?, stopReason?, usage?, costUsd?, latencyMs?, error? }]
 */
export const appendMessages = (conversationId, rows, now = new Date()) => prisma.$transaction(async (tx) => {
  const last = await tx.chatMessage.aggregate({ where: { conversationId }, _max: { seq: true } });
  let seq = (last._max.seq ?? -1) + 1;
  const saved = [];
  for (const row of rows) {
    saved.push(await tx.chatMessage.create({
      data: {
        conversationId,
        seq: seq++,
        apiRole: toEnum[row.role],
        content: row.content,
        visibleText: row.visibleText ?? null,
        cards: row.cards?.length ? row.cards : undefined,
        toolNames: row.toolNames || [],
        model: row.model ?? null,
        stopReason: row.stopReason ?? null,
        inputTokens: row.usage?.input || 0,
        outputTokens: row.usage?.output || 0,
        cacheReadTokens: row.usage?.cacheRead || 0,
        cacheWriteTokens: row.usage?.cacheWrite || 0,
        costUsd: row.costUsd || 0,
        latencyMs: row.latencyMs ?? null,
        error: row.error ?? null,
      },
      select: { id: true, seq: true },
    }));
  }
  await tx.chatConversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } });
  return saved;
});

/** Takes the chat's reply lock; false when another reply holds it (and has not gone stale). */
export const lockConversation = async (id, now, until) => (await prisma.chatConversation.updateMany({
  where: { id, OR: [{ replyingUntil: null }, { replyingUntil: { lt: now } }] },
  data: { replyingUntil: until },
})).count === 1;

export const unlockConversation = (id) => prisma.chatConversation.updateMany({ where: { id }, data: { replyingUntil: null } });

/** Messages the person typed (in any chat) since `since`. */
export const countUserTurnsSince = (userId, since) => prisma.chatMessage.count({
  where: { apiRole: 'USER', visibleText: { not: null }, createdAt: { gte: since }, conversation: { userId } },
});

/** Messages the person typed in this chat. */
export const countConversationTurns = (conversationId) => prisma.chatMessage.count({
  where: { conversationId, apiRole: 'USER', visibleText: { not: null } },
});

/** Estimated US$ spent on every assistant reply since `since`. */
export const spendSince = async (since) => (await prisma.chatMessage.aggregate({
  where: { createdAt: { gte: since }, costUsd: { gt: 0 } },
  _sum: { costUsd: true },
}))._sum.costUsd || 0;

/** What the apps show of a chat: the person's messages and the assistant's replies, in order. */
export const visibleMessages = async (conversationId) => (await prisma.chatMessage.findMany({
  where: { conversationId, visibleText: { not: null } },
  select: { id: true, apiRole: true, visibleText: true, cards: true, feedback: true, stopReason: true, createdAt: true },
  orderBy: { seq: 'asc' },
})).map((m) => ({
  id: m.id,
  role: fromEnum[m.apiRole],
  text: m.visibleText,
  cards: m.cards || [],
  feedback: m.feedback,
  stopped: m.stopReason === 'interrupted',
  failed: m.stopReason === 'error',
  createdAt: m.createdAt,
}));

/** Thumbs up / down on one of the assistant's replies in the person's own chat. */
export const setFeedback = async (messageId, userId, feedback) => (await prisma.chatMessage.updateMany({
  where: { id: messageId, apiRole: 'ASSISTANT', visibleText: { not: null }, conversation: { userId } },
  data: { feedback },
})).count > 0;

/** Deletes chats whose last message is older than `cutoff`. */
export const purgeOlderThan = async (cutoff) => (await prisma.chatConversation.deleteMany({ where: { lastMessageAt: { lt: cutoff } } })).count;
