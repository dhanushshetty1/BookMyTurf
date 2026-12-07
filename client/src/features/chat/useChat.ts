import { useCallback, useEffect, useRef, useState } from 'react';
import { ChatRequestError, chatService } from '../../services/chatService';
import { CHAT_TEXT } from './chatLabels';
import type { ChatMessage, ChatStatus, ChatStreamEvent } from './chatTypes';

/**
 * Typed questions the menu could not match, answered by the AI. One short thread per answer
 * screen: `reset` starts a new one. Lives as long as the launcher, so a reply keeps arriving while
 * the panel is closed; the launcher mounts it per account, so switching accounts starts clean.
 * Same behaviour as the app's useChat.ts.
 */
export function useChat(userId: string) {
  const [status, setStatus] = useState<ChatStatus | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Whether typed questions can reach the AI; a reply still running stops when this unmounts.
  useEffect(() => {
    let live = true;
    chatService.status().then((s) => { if (live) setStatus(s); }).catch(() => { if (live) setStatus(null); });
    return () => {
      live = false;
      abortRef.current?.abort();
    };
  }, [userId]);

  const updateLast = (change: (m: ChatMessage) => ChatMessage) => setMessages((list) => {
    if (!list.length || list[list.length - 1].role !== 'assistant') return list;
    return [...list.slice(0, -1), change(list[list.length - 1])];
  });

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setConversationId(null);
    setMessages([]);
  }, []);

  /** Asks the AI. Refusals before a reply (switched off, limit reached) show as a failed answer. */
  const send = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text || sending) return;
    setSending(true);
    setMessages((list) => [...list, { id: null, role: 'user', text, cards: [] }, { id: null, role: 'assistant', text: '', cards: [], pending: true, status: null }]);
    if (!navigator.onLine) {
      updateLast((m) => ({ ...m, pending: false, failed: true, text: CHAT_TEXT.offline }));
      setSending(false);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;

    const onEvent = (e: ChatStreamEvent) => {
      switch (e.event) {
        case 'start':
          setConversationId(e.data.conversationId);
          break;
        case 'status':
          updateLast((m) => ({ ...m, status: e.data.text }));
          break;
        case 'text':
          updateLast((m) => ({ ...m, text: m.text + e.data.delta, status: null }));
          break;
        case 'card':
          updateLast((m) => ({ ...m, cards: [...m.cards, e.data.card] }));
          break;
        case 'done':
          updateLast((m) => ({
            ...m,
            id: e.data.messageId,
            text: e.data.text,
            cards: e.data.cards,
            pending: false,
            status: null,
            stopped: e.data.error === 'STOPPED',
            failed: Boolean(e.data.error) && e.data.error !== 'STOPPED',
          }));
          setStatus((s) => (s ? { ...s, remainingToday: e.data.remainingToday } : s));
          // A refused key or request pauses typing on the server: follow it here.
          if (['AUTH', 'BAD_REQUEST'].includes(e.data.error || '')) setStatus((s) => (s ? { ...s, enabled: false } : s));
          break;
      }
    };

    try {
      await chatService.send({ conversationId, text }, { signal: controller.signal, onEvent });
      // A stream that ended without `done` (connection dropped at the very end).
      updateLast((m) => (m.pending ? { ...m, pending: false, status: null, failed: !m.text, text: m.text || CHAT_TEXT.offline } : m));
    } catch (err) {
      if (controller.signal.aborted) {
        updateLast((m) => ({ ...m, pending: false, status: null, stopped: true }));
        return;
      }
      if (err instanceof ChatRequestError) {
        if (err.code === 'CHAT_DAILY_LIMIT') setStatus((s) => (s ? { ...s, remainingToday: 0 } : s));
        if (['CHAT_OFF', 'CHAT_NOT_CONFIGURED', 'CHAT_RESTING'].includes(err.code || '')) setStatus((s) => (s ? { ...s, enabled: false } : s));
        // This chat can't take more (full, account type changed): the next question starts a new one.
        if (['CHAT_FULL', 'CHAT_READ_ONLY', 'CHAT_ENGINE_CHANGED', 'CHAT_NOT_FOUND'].includes(err.code || '')) setConversationId(null);
        updateLast((m) => ({ ...m, pending: false, status: null, failed: true, text: err.message }));
        return;
      }
      updateLast((m) => ({ ...m, pending: false, status: null, failed: true, text: m.text ? m.text : CHAT_TEXT.offline }));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setSending(false);
    }
  }, [conversationId, sending]);

  const stop = useCallback(() => abortRef.current?.abort(), []);

  /** Sends the last question again after a failed reply. */
  const retry = useCallback(async () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser || sending) return;
    setMessages((list) => list.slice(0, list.length - 2));
    await send(lastUser.text);
  }, [messages, send, sending]);

  const giveFeedback = useCallback(async (messageId: string, value: 'UP' | 'DOWN') => {
    const current = messages.find((m) => m.id === messageId)?.feedback ?? null;
    const next = current === value ? null : value;
    setMessages((list) => list.map((m) => (m.id === messageId ? { ...m, feedback: next } : m)));
    try { await chatService.feedback(messageId, next); }
    catch { setMessages((list) => list.map((m) => (m.id === messageId ? { ...m, feedback: current } : m))); }
  }, [messages]);

  return { status, messages, sending, send, stop, retry, reset, giveFeedback };
}

export type Chat = ReturnType<typeof useChat>;
