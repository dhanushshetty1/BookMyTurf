// The assistant's API (server/src/modules/chat). Replies stream as Server-Sent Events over a POST,
// read with fetch (axios cannot stream in the browser); everything else goes through the api client.
import api, { notifySessionEnded } from './api';
import { CONFIG } from '../config';
import type { ChatMenuRequest, ChatMenuScreen, ChatStatus, ChatStreamEvent } from '../features/chat/chatTypes';

/** A refusal before the reply starts (switched off, daily limit, chat busy ...), with the server's code. */
export class ChatRequestError extends Error {
  status: number;
  code: string | null;
  constructor(status: number, code: string | null, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Every complete event in `buffer`, and what is left over (an event still arriving). */
export const parseEvents = (buffer: string): { events: ChatStreamEvent[]; rest: string } => {
  const events: ChatStreamEvent[] = [];
  const chunks = buffer.split('\n\n');
  const rest = chunks.pop() ?? '';
  for (const chunk of chunks) {
    let event = '';
    let data = '';
    for (const line of chunk.split('\n')) {
      if (line.startsWith('event: ')) event = line.slice(7);
      else if (line.startsWith('data: ')) data += line.slice(6);
    }
    if (!event || !data) continue; // keep-alive comments
    try {
      events.push({ event, data: JSON.parse(data) } as ChatStreamEvent);
    } catch {
      // A malformed event is skipped; `done` still carries the saved reply.
    }
  }
  return { events, rest };
};

export const chatService = {
  status: async (): Promise<ChatStatus> => (await api.get('/chat/status')).data,
  /** One tap, or typed text matched to a step (free: no AI). */
  menu: async (request: ChatMenuRequest | { text: string }): Promise<ChatMenuScreen> => (await api.post('/chat/menu', request)).data,
  feedback: async (messageId: string, feedback: 'UP' | 'DOWN' | null): Promise<void> => {
    await api.post(`/chat/messages/${messageId}/feedback`, { feedback });
  },

  /** Sends a message and calls `onEvent` for each part of the reply as it arrives. */
  async send(
    { conversationId, text }: { conversationId: string | null; text: string },
    { signal, onEvent }: { signal: AbortSignal; onEvent: (event: ChatStreamEvent) => void },
  ): Promise<void> {
    const token = localStorage.getItem('token');
    const response = await fetch(`${CONFIG.API_BASE_URL}/chat/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ conversationId, text }),
      signal,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      if (response.status === 401 && body.code === 'SESSION_ENDED') notifySessionEnded(body);
      const message = body.errors?.[0]?.message || body.message || 'The assistant could not answer. Please try again.';
      throw new ChatRequestError(response.status, body.code || null, message);
    }
    if (!response.body) {
      parseEvents(`${await response.text()}\n\n`).events.forEach(onEvent);
      return;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = parseEvents(buffer);
      buffer = rest;
      events.forEach(onEvent);
    }
    parseEvents(`${buffer}${decoder.decode()}\n\n`).events.forEach(onEvent);
  },
};
