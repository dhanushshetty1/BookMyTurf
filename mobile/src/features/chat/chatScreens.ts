// The assistant's screens, one at a time (same behaviour as the website's chatScreens.ts): a stack
// for Back, taps that open a step, chips that swap the current screen, and typed text that the
// server matches to a step (free) or, when nothing matches, hands to the AI. Screens come from the
// server, so the wording is the same everywhere. Kept while the app runs (leaving the chat screen
// and coming back returns to it).
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiErrorMessage } from '../../services/api';
import { chatService } from './chatService';
import { aiAvailable, CHAT_TEXT } from './chatLabels';
import type { ChatMenuOption, ChatMenuRequest, ChatMenuScreen } from './chatTypes';
import type { Chat } from './useChat';

type Request = ChatMenuRequest | { text: string };

export type ScreenEntry =
  | { id: number; kind: 'menu'; request: Request; screen: ChatMenuScreen }
  /** An AI answer; `fallback` is the menu shown if it fails. */
  | { id: number; kind: 'ai'; fallback: ChatMenuScreen | null };

/** How a new screen joins the stack. */
type How = 'push' | 'replace' | 'home';

const HOME: ChatMenuRequest = { step: 'home', params: {} };
const KEEP = 30;
/** The signed-in account's screens while the app runs (another sign-in drops them). */
const kept = new Map<string, ScreenEntry[]>();

/** Saved screens (AI answers are not kept: their chat closes with the screen). */
const load = (scope: string): ScreenEntry[] => {
  for (const key of kept.keys()) if (key !== scope) kept.delete(key);
  return (kept.get(scope) ?? []).filter((e) => e.kind === 'menu');
};

/** One stack per account and role: a role change (a player approved as an owner) starts fresh. */
export function useChatScreens(userId: string, role: string, chat: Chat) {
  const scope = `${userId}:${role}`;
  const [stack, setStack] = useState<ScreenEntry[]>(() => load(scope));
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{ message: string; request: Request; how: How } | null>(null);
  const busy = useRef(false);
  const nextId = useRef(stack.reduce((max, e) => Math.max(max, e.id), 0) + 1);

  useEffect(() => {
    kept.set(scope, stack.filter((e) => e.kind === 'menu'));
  }, [stack, scope]);

  const place = useCallback((entry: ScreenEntry, how: How) => setStack((s) => {
    if (how === 'home') return [entry];
    if (how === 'replace' && s.length) return [...s.slice(0, -1), entry];
    return [...s, entry].slice(-KEEP);
  }), []);

  /** Loads a screen from the server and places it. Returns the screen, or null when it failed. */
  const go = useCallback(async (request: Request, how: How): Promise<ChatMenuScreen | null> => {
    if (busy.current) return null;
    busy.current = true;
    setLoading(true);
    setFailure(null);
    try {
      const screen = await chatService.menu(request);
      if (!screen.unmatched) place({ id: nextId.current++, kind: 'menu', request, screen }, screen.step === 'home' ? 'home' : how);
      return screen;
    } catch (err) {
      setFailure({ message: apiErrorMessage(err, CHAT_TEXT.menuFailed), request, how });
      return null;
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [place]);

  /** A tap: chips swap the current screen (so Back skips them); anything else opens a new one. */
  const open = useCallback((option: ChatMenuOption) => {
    void go({ step: option.step, params: option.params }, option.kind === 'chip' ? 'replace' : 'push');
  }, [go]);

  const home = useCallback(() => { void go(HOME, 'home'); }, [go]);

  /** Loads the current screen again (after it failed). */
  const reload = useCallback(() => {
    const top = stack[stack.length - 1];
    if (top?.kind === 'menu') void go(top.request, 'replace');
  }, [go, stack]);

  const back = useCallback(() => {
    setFailure(null);
    setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  }, []);

  /** Typed text: the menu first (free and instant), the AI when nothing matches. */
  const ask = useCallback(async (text: string) => {
    const top = stack[stack.length - 1];
    if (top?.kind === 'ai') { await chat.send(text); return; }
    const screen = await go({ text }, 'push');
    if (!screen?.unmatched) return;
    if (aiAvailable(chat.status)) {
      chat.reset();
      place({ id: nextId.current++, kind: 'ai', fallback: screen }, 'push');
      await chat.send(text);
    } else {
      place({ id: nextId.current++, kind: 'menu', request: { text }, screen }, 'push');
    }
  }, [chat, go, place, stack]);

  /** Tries a tap or typed text again after it could not load. */
  const retry = useCallback(() => {
    if (!failure) return;
    if ('text' in failure.request) void ask(failure.request.text);
    else void go(failure.request, failure.how);
  }, [ask, failure, go]);

  // The main menu when the panel first opens.
  const start = useCallback(() => {
    if (!stack.length) void go(HOME, 'home');
  }, [go, stack.length]);

  return {
    current: stack[stack.length - 1] ?? null,
    depth: stack.length,
    loading,
    error: failure ? { message: failure.message, retry } : null,
    open, home, back, ask, start, reload,
  };
}

export type ChatScreens = ReturnType<typeof useChatScreens>;
