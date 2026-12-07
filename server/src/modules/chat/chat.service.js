// The assistant: checks, the reply loop, and the chat list.
//
// One reply ("turn"): the person's text and the app's time note are saved, then Claude is asked
// for a reply. When it asks for lookups, they run (in parallel, as the signed-in account) and
// Claude is asked again, up to LIMITS.maxToolRounds times. Text streams to the app as it is
// written. Every finished step is saved, so the history Claude sees next time is exactly what it
// saw this time (history is only ever appended to, never edited).
import { httpError } from '../../core/utils/http-error.js';
import {
  LIMITS, costOf, currentModel, dailyBudgetRs, isChatSwitchedOn, messagesPerDay, providerOfModel, usdToInr,
} from './chat.config.js';
import { systemFor, turnNote } from './chat.prompts.js';
import { istDayStart } from './chat.time.js';
import { ProviderError } from './provider/claude.provider.js';
import { logger } from '../../core/config/logger.js';

const chatError = (status, code, message) => Object.assign(httpError(status, message), { publicCode: code });

/** What people see when a reply cannot be given (also saved as the reply). */
export const REPLY_TEXT = {
  refused: 'Sorry, I can\'t help with that one. I can help with venues, slots, bookings, offers, refunds and how TurfArena works.',
  busy: 'The assistant is very busy right now. Please try again in a minute.',
  failed: 'Sorry, something went wrong while answering. Please try again.',
  tooLong: 'Sorry, that answer got too long. Could you ask about one thing at a time?',
  empty: 'Sorry, I don\'t have an answer for that. Could you put it another way?',
  stopped: 'The reply was stopped before it finished.',
};

const titleOf = (text) => (text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text);

/**
 * Makes stored history safe to send even if an earlier reply crashed half way (e.g. the database
 * went away): an app note or a person's message is always followed by a reply, and every lookup
 * request by its results. The same history always gives the same result, so nothing Claude saw
 * before changes.
 */
export const repairHistory = (messages) => {
  const out = [];
  for (const m of messages) {
    // A person's new message starts a turn: the turn before it must have ended with a reply.
    if (m.role === 'user' && !isToolResults(m)) closeTurn(out);
    out.push({ role: m.role, content: m.content });
  }
  closeTurn(out);
  return out;
};

const isToolResults = (m) => Array.isArray(m.content) && m.content.length > 0 && m.content.every((b) => b.type === 'tool_result');
const toolUsesOf = (m) => (m?.role === 'assistant' && Array.isArray(m.content) ? m.content.filter((b) => b.type === 'tool_use') : []);

/** Ends an unfinished turn: answers pending lookups with an error, then adds a "stopped" reply. */
const closeTurn = (out) => {
  const last = out[out.length - 1];
  if (!last || (last.role === 'assistant' && !toolUsesOf(last).length)) return;
  const pending = toolUsesOf(last);
  if (pending.length) {
    out.push({ role: 'user', content: pending.map((t) => ({ type: 'tool_result', tool_use_id: t.id, content: 'No result (the reply was interrupted).', is_error: true })) });
  }
  out.push({ role: 'assistant', content: REPLY_TEXT.stopped });
};

export const createChatService = ({ provider, repo, tools, now = () => new Date(), nameOf = async () => null }) => {
  const providerName = provider?.name === 'gemini' ? 'gemini' : 'claude';
  /** The model new chats use: the provider's own (e.g. Gemini while testing), else the admin's choice. */
  const modelForNewChat = () => provider?.model || currentModel().id;
  /** Why a saved chat can only be read now, or null. */
  const readOnlyReasonOf = async (conversation, user) => {
    if (conversation.role !== user.role) return 'ROLE_CHANGED';
    if (providerOfModel(conversation.model) !== providerName) return 'ENGINE_CHANGED';
    if (await repo.countConversationTurns(conversation.id) >= LIMITS.maxTurnsPerConversation) return 'FULL';
    return null;
  };
  // Set when the AI service refused the key or the request: typing pauses so people get the menu
  // instead of an error. Cleared after LIMITS.providerCooldownMs.
  let unavailableUntil = 0;
  const providerUnavailable = () => Date.now() < unavailableUntil;
  const remainingFor = async (user) => Math.max(0, messagesPerDay() - await repo.countUserTurnsSince(user.id, istDayStart(now())));

  /** Whether the assistant can answer, and how many messages the person has left today. */
  const status = async (user) => {
    // `menu`: the tap-first menu always works. `enabled`: typing to the AI works.
    const base = { menu: true, maxInputChars: LIMITS.maxInputChars, dailyLimit: messagesPerDay() };
    if (!provider || providerUnavailable()) return { ...base, enabled: false, reason: 'NOT_CONFIGURED', remainingToday: 0 };
    if (!isChatSwitchedOn()) return { ...base, enabled: false, reason: 'OFF', remainingToday: 0 };
    if (await resting()) return { ...base, enabled: false, reason: 'RESTING', remainingToday: 0 };
    return { ...base, enabled: true, remainingToday: await remainingFor(user) };
  };

  const resting = async () => {
    const budget = dailyBudgetRs();
    if (!budget) return false;
    return (await repo.spendSince(istDayStart(now()))) * usdToInr() >= budget;
  };

  /**
   * Everything that can refuse a message, before any reply starts (so the app gets a plain HTTP
   * error). Takes the chat's lock; `reply` releases it. Returns the chat to reply in.
   */
  const prepare = async (user, { conversationId = null, text }) => {
    if (!provider || providerUnavailable()) throw chatError(503, 'CHAT_NOT_CONFIGURED', 'Typed questions aren\'t available right now. The menu still works.');
    if (!isChatSwitchedOn()) throw chatError(503, 'CHAT_OFF', 'The assistant is switched off right now.');
    const clean = String(text || '').trim();
    if (!clean) throw chatError(400, 'CHAT_EMPTY', 'Type a message first.');
    if (clean.length > LIMITS.maxInputChars) throw chatError(400, 'CHAT_TOO_LONG', `Keep messages under ${LIMITS.maxInputChars} characters.`);

    const remaining = await remainingFor(user);
    if (remaining <= 0) throw chatError(429, 'CHAT_DAILY_LIMIT', 'You\'ve reached today\'s assistant limit. It resets at midnight.');
    if (await resting()) throw chatError(503, 'CHAT_RESTING', 'The assistant is resting for today. Please try again tomorrow.');

    let conversation;
    let isNew = false;
    if (conversationId) {
      conversation = await repo.findConversation(conversationId, user.id);
      if (!conversation) throw chatError(404, 'CHAT_NOT_FOUND', 'Chat not found.');
      const reason = await readOnlyReasonOf(conversation, user);
      if (reason === 'ROLE_CHANGED') throw chatError(409, 'CHAT_READ_ONLY', 'Your account type changed since this chat. Start a new chat.');
      if (reason === 'ENGINE_CHANGED') throw chatError(409, 'CHAT_ENGINE_CHANGED', 'The assistant has changed since this chat. Start a new chat.');
      if (reason === 'FULL') throw chatError(409, 'CHAT_FULL', 'This chat is full. Start a new chat to keep going.');
    } else {
      conversation = await repo.createConversation({ userId: user.id, role: user.role, model: modelForNewChat(), title: titleOf(clean) });
      isNew = true;
    }
    const at = now();
    if (!await repo.lockConversation(conversation.id, at, new Date(at.getTime() + LIMITS.lockMs))) {
      throw chatError(409, 'CHAT_BUSY', 'Wait for the current answer to finish.');
    }
    return { conversation, isNew, text: clean, remaining };
  };

  /**
   * Writes the reply. `emit(event, data)` sends progress to the app:
   * start, status { text }, text { delta }, card { card }, done { messageId, text, cards, remainingToday }.
   * Never throws for reply problems: they end with `done` carrying a friendly text (and `error`).
   */
  const reply = async (user, prepared, { emit = () => {}, signal = null } = {}) => {
    const { conversation: conv, text } = prepared;
    const started = Date.now();
    const timeout = AbortSignal.timeout(LIMITS.replyTimeoutMs);
    const stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const cards = [];
    const toolNames = [];
    let shown = '';
    let roundHasText = false;
    let saved = false;
    let openingSaved = false;

    const finish = async ({ content, visibleText, stopReason, error = null, result = null }) => {
      const [row] = await repo.appendMessages(conv.id, [{
        role: 'assistant',
        content,
        visibleText,
        cards,
        toolNames: [...new Set(toolNames)],
        model: conv.model,
        stopReason,
        usage: result?.usage,
        costUsd: result ? costOf(conv.model, result.usage) : 0,
        latencyMs: Date.now() - started,
        error,
      }], now());
      saved = true;
      emit('done', { messageId: row.id, text: visibleText, cards, remainingToday: Math.max(0, prepared.remaining - 1), ...(error ? { error } : {}) });
    };

    try {
      emit('start', { conversationId: conv.id, title: conv.title, isNew: prepared.isNew });
      const history = repairHistory(await repo.loadMessages(conv.id));
      const opening = [
        { role: 'user', content: text, visibleText: text },
        { role: 'system', content: turnNote({ ...user, name: await nameOf(user.id) }, now()) },
      ];
      await repo.appendMessages(conv.id, opening, now());
      openingSaved = true;
      const messages = [...history, ...opening.map(({ role, content }) => ({ role, content }))];
      const ctx = { user, now: now(), cards };

      for (let round = 0; ; round += 1) {
        roundHasText = false;
        const result = await provider.streamTurn({
          model: conv.model,
          system: systemFor(conv.role),
          tools: tools.definitions(conv.role),
          // Out of lookup rounds: the model must answer with what it has.
          toolChoice: round >= LIMITS.maxToolRounds ? { type: 'none' } : null,
          messages,
          signal: stop,
          userId: user.id,
          onText: (delta) => {
            const piece = !roundHasText && shown && !/\s$/.test(shown) ? `\n\n${delta}` : delta;
            roundHasText = true;
            shown += piece;
            emit('text', { delta: piece });
          },
          onToolStart: (name) => {
            const line = tools.statusOf(name, conv.role);
            if (line) emit('status', { text: line });
          },
        });

        if (result.stopReason === 'refusal') {
          return await finish({ content: REPLY_TEXT.refused, visibleText: REPLY_TEXT.refused, stopReason: 'refusal', result });
        }
        if (!result.toolUses.length) {
          const truncated = result.stopReason === 'max_tokens';
          const visible = shown.trim() ? `${shown.trim()}${truncated ? '…' : ''}` : REPLY_TEXT.empty;
          // A reply with no text block at all is replaced, so the history shows what the person saw.
          const content = result.content.some((b) => b.type === 'text' && b.text.trim()) ? result.content : visible;
          return await finish({ content, visibleText: visible, stopReason: result.stopReason, result });
        }
        if (result.stopReason !== 'tool_use') {
          // Cut off while asking for a lookup: never run a half-written request.
          return await finish({ content: shown.trim() || REPLY_TEXT.tooLong, visibleText: REPLY_TEXT.tooLong, stopReason: 'error', error: 'TRUNCATED', result });
        }

        const before = cards.length;
        const outcomes = await Promise.all(result.toolUses.map((call) => tools.run(call, ctx)));
        toolNames.push(...result.toolUses.map((call) => call.name));
        const toolResults = result.toolUses.map((call, i) => ({
          type: 'tool_result', tool_use_id: call.id, content: outcomes[i].content, ...(outcomes[i].isError ? { is_error: true } : {}),
        }));
        await repo.appendMessages(conv.id, [
          { role: 'assistant', content: result.content, model: conv.model, stopReason: 'tool_use', usage: result.usage, costUsd: costOf(conv.model, result.usage), toolNames: result.toolUses.map((c) => c.name) },
          { role: 'user', content: toolResults },
        ], now());
        for (const card of cards.slice(before)) emit('card', { card });
        messages.push({ role: 'assistant', content: result.content }, { role: 'user', content: toolResults });
        if (stop.aborted) throw new ProviderError('aborted', 'Reply stopped');
      }
    } catch (error) {
      if (saved) return;
      const kind = error instanceof ProviderError ? error.kind : 'failed';
      if (!openingSaved) {
        // Nothing of this turn was saved, so nothing is added: the chat stays as it was.
        logger.error('Chat reply failed before it started', error);
        emit('done', { messageId: null, text: REPLY_TEXT.failed, cards, remainingToday: prepared.remaining, error: 'FAILED' });
        return;
      }
      const timedOut = kind === 'aborted' && timeout.aborted && !signal?.aborted;
      if (kind === 'aborted' && !timedOut) {
        // The person closed the chat or pressed Stop: keep what they saw.
        await finish({ content: shown.trim() || REPLY_TEXT.stopped, visibleText: shown.trim() || REPLY_TEXT.stopped, stopReason: 'interrupted', error: 'STOPPED' }).catch(() => {});
        return;
      }
      if (!(error instanceof ProviderError)) logger.error('Chat reply failed', error);
      else if (['auth', 'bad_request', 'failed'].includes(kind)) logger.error(`Chat provider error (${kind})`, error.cause instanceof Error ? error.cause : error);
      // A refused key or request will fail for the next person too: pause typing for a while.
      if (['auth', 'bad_request'].includes(kind)) unavailableUntil = Date.now() + LIMITS.providerCooldownMs;
      const friendly = kind === 'busy' ? REPLY_TEXT.busy : REPLY_TEXT.failed;
      await finish({
        content: shown.trim() || friendly,
        visibleText: shown.trim() ? `${shown.trim()}\n\n${friendly}` : friendly,
        stopReason: 'error',
        error: timedOut ? 'TIMEOUT' : kind.toUpperCase(),
      }).catch((saveError) => {
        logger.error('Chat reply could not be saved', saveError);
        emit('done', { messageId: null, text: friendly, cards, remainingToday: Math.max(0, prepared.remaining - 1), error: 'FAILED' });
      });
    } finally {
      await repo.unlockConversation(conv.id).catch(() => {});
    }
  };

  const listConversations = async (user, { before = null } = {}) => ({
    conversations: (await repo.listConversations(user.id, { before, limit: 20 })).map((c) => ({
      id: c.id, title: c.title, createdAt: c.createdAt, lastMessageAt: c.lastMessageAt, readOnly: c.role !== user.role || providerOfModel(c.model) !== providerName,
    })),
  });

  const getConversation = async (user, id) => {
    const conversation = await repo.findConversation(id, user.id);
    if (!conversation) throw chatError(404, 'CHAT_NOT_FOUND', 'Chat not found.');
    const [messages, readOnlyReason] = await Promise.all([repo.visibleMessages(id), readOnlyReasonOf(conversation, user)]);
    return {
      conversation: { id: conversation.id, title: conversation.title, createdAt: conversation.createdAt, lastMessageAt: conversation.lastMessageAt },
      messages,
      readOnly: Boolean(readOnlyReason),
      readOnlyReason,
    };
  };

  const deleteConversation = async (user, id) => {
    if (!await repo.deleteConversation(id, user.id)) throw chatError(404, 'CHAT_NOT_FOUND', 'Chat not found.');
    return { deleted: true };
  };

  const setFeedback = async (user, messageId, feedback) => {
    if (!await repo.setFeedback(messageId, user.id, feedback)) throw chatError(404, 'CHAT_NOT_FOUND', 'Message not found.');
    return { feedback };
  };

  return { status, prepare, reply, listConversations, getConversation, deleteConversation, setFeedback };
};
