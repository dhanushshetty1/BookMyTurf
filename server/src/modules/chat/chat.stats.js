// The admin dashboard's Assistant section: is it on, how much is it used, what does it cost, and
// which answers did people mark as not helpful (to fix help articles and tools). Who asked is
// never shown: only the account type, the question and the answer.
import prisma from '../../core/config/db.js';
import { currentModel, dailyBudgetRs, isChatSwitchedOn, messagesPerDay, usdToInr } from './chat.config.js';
import { istDayStart } from './chat.time.js';

const DAY_MS = 86_400_000;
const ROLE_WORDS = { USER: 'Player', OWNER: 'Owner', ADMIN: 'Staff admin', SUPER_ADMIN: 'Super admin' };
const rupees = (usd) => Math.round(usd * usdToInr() * 100) / 100;

export const assistantOverview = async (now = new Date()) => {
  const today = istDayStart(now);
  const weekAgo = new Date(today.getTime() - 6 * DAY_MS);
  const typed = { apiRole: 'USER', visibleText: { not: null } };
  const replies = { apiRole: 'ASSISTANT', visibleText: { not: null } };

  const [people, chats, messages, answered, failed, spend, latency, week, weekSpend, helpful, notHelpful, downvoted] = await Promise.all([
    prisma.chatConversation.findMany({ where: { lastMessageAt: { gte: today } }, distinct: ['userId'], select: { userId: true } }),
    prisma.chatConversation.count({ where: { createdAt: { gte: today } } }),
    prisma.chatMessage.count({ where: { ...typed, createdAt: { gte: today } } }),
    prisma.chatMessage.count({ where: { ...replies, createdAt: { gte: today } } }),
    prisma.chatMessage.count({ where: { ...replies, stopReason: 'error', createdAt: { gte: today } } }),
    prisma.chatMessage.aggregate({ where: { createdAt: { gte: today } }, _sum: { costUsd: true } }),
    prisma.chatMessage.aggregate({ where: { ...replies, stopReason: { notIn: ['error', 'interrupted'] }, createdAt: { gte: today } }, _avg: { latencyMs: true } }),
    prisma.chatMessage.count({ where: { ...typed, createdAt: { gte: weekAgo } } }),
    prisma.chatMessage.aggregate({ where: { createdAt: { gte: weekAgo } }, _sum: { costUsd: true } }),
    prisma.chatMessage.count({ where: { feedback: 'UP', createdAt: { gte: weekAgo } } }),
    prisma.chatMessage.count({ where: { feedback: 'DOWN', createdAt: { gte: weekAgo } } }),
    prisma.chatMessage.findMany({
      where: { feedback: 'DOWN' },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, seq: true, conversationId: true, visibleText: true, toolNames: true, createdAt: true, conversation: { select: { role: true } } },
    }),
  ]);

  // The question each down-voted answer replied to.
  const questions = await Promise.all(downvoted.map((m) => prisma.chatMessage.findFirst({
    where: { conversationId: m.conversationId, seq: { lt: m.seq }, ...typed },
    orderBy: { seq: 'desc' },
    select: { visibleText: true },
  })));

  return {
    status: {
      enabled: isChatSwitchedOn(),
      configured: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
      model: currentModel().label,
      messagesPerPersonPerDay: messagesPerDay(),
      dailyBudgetRs: dailyBudgetRs(),
      usdToInr: usdToInr(),
    },
    today: {
      people: people.length,
      chats,
      messages,
      answered,
      failed,
      spendRs: rupees(spend._sum.costUsd || 0),
      avgReplySeconds: latency._avg.latencyMs ? Math.round(latency._avg.latencyMs / 100) / 10 : null,
    },
    last7Days: { messages: week, spendRs: rupees(weekSpend._sum.costUsd || 0), helpful, notHelpful },
    notHelpful: downvoted.map((m, i) => ({
      id: m.id,
      at: m.createdAt,
      role: ROLE_WORDS[m.conversation.role] || m.conversation.role,
      question: questions[i]?.visibleText || '',
      answer: m.visibleText,
      lookups: m.toolNames,
    })),
  };
};
