// An in-memory twin of server/src/modules/chat/chat.repo.js for tests of the assistant's logic.
import crypto from 'node:crypto';

export const createMemoryChatRepo = () => {
  const conversations = new Map();
  const messages = [];
  const mine = (id, userId) => {
    const c = conversations.get(id);
    return c && c.userId === userId ? c : null;
  };
  const of = (conversationId) => messages.filter((m) => m.conversationId === conversationId).sort((a, b) => a.seq - b.seq);

  return {
    conversations,
    messages,
    async findConversation(id, userId) { return mine(id, userId) ? { ...mine(id, userId) } : null; },
    async createConversation({ userId, role, model, title }) {
      const c = { id: crypto.randomUUID(), userId, role, model, title, replyingUntil: null, createdAt: new Date(), lastMessageAt: new Date() };
      conversations.set(c.id, c);
      return { ...c };
    },
    async listConversations(userId) {
      return [...conversations.values()].filter((c) => c.userId === userId).sort((a, b) => b.lastMessageAt - a.lastMessageAt);
    },
    async deleteConversation(id, userId) {
      if (!mine(id, userId)) return false;
      conversations.delete(id);
      for (let i = messages.length - 1; i >= 0; i -= 1) if (messages[i].conversationId === id) messages.splice(i, 1);
      return true;
    },
    async loadMessages(conversationId) {
      return of(conversationId).map((m) => ({ id: m.id, seq: m.seq, role: m.role, content: structuredClone(m.content) }));
    },
    async appendMessages(conversationId, rows, now = new Date()) {
      if (!conversations.has(conversationId)) throw new Error('Conversation is gone');
      let seq = of(conversationId).length;
      const saved = rows.map((row) => {
        const m = { id: crypto.randomUUID(), conversationId, seq: seq++, createdAt: now, feedback: null, ...structuredClone(row) };
        messages.push(m);
        return { id: m.id, seq: m.seq };
      });
      conversations.get(conversationId).lastMessageAt = now;
      return saved;
    },
    async lockConversation(id, now, until) {
      const c = conversations.get(id);
      if (c.replyingUntil && c.replyingUntil >= now) return false;
      c.replyingUntil = until;
      return true;
    },
    async unlockConversation(id) { if (conversations.has(id)) conversations.get(id).replyingUntil = null; },
    async countUserTurnsSince(userId, since) {
      return messages.filter((m) => m.role === 'user' && m.visibleText && m.createdAt >= since && conversations.get(m.conversationId)?.userId === userId).length;
    },
    async countConversationTurns(conversationId) { return of(conversationId).filter((m) => m.role === 'user' && m.visibleText).length; },
    async spendSince(since) { return messages.filter((m) => m.createdAt >= since).reduce((sum, m) => sum + (m.costUsd || 0), 0); },
    async visibleMessages(conversationId) {
      return of(conversationId).filter((m) => m.visibleText).map((m) => ({ id: m.id, role: m.role, text: m.visibleText, cards: m.cards || [], feedback: m.feedback, stopped: m.stopReason === 'interrupted', failed: m.stopReason === 'error' }));
    },
    async setFeedback(messageId, userId, feedback) {
      const m = messages.find((x) => x.id === messageId && x.role === 'assistant' && x.visibleText);
      if (!m || conversations.get(m.conversationId)?.userId !== userId) return false;
      m.feedback = feedback;
      return true;
    },
  };
};
