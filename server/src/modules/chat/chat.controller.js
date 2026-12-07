import { chatMenu, chatService } from './chat.instance.js';

/** Chats are personal and change with every message: nothing may cache these replies. */
const noStore = (res) => res.set('Cache-Control', 'no-store');

const json = (work) => async (req, res, next) => {
  try {
    noStore(res);
    res.json(await work(req));
  } catch (error) {
    next(error);
  }
};

export const getStatus = json((req) => chatService().status(req.user));
export const listConversations = json((req) => chatService().listConversations(req.user, { before: req.query.before }));
export const getConversation = json((req) => chatService().getConversation(req.user, req.params.id));
export const deleteConversation = json((req) => chatService().deleteConversation(req.user, req.params.id));
export const openMenu = json((req) => chatMenu().open(req.user, req.body));
export const setFeedback = json((req) => chatService().setFeedback(req.user, req.params.id, req.body.feedback));

const HEARTBEAT_MS = 15_000;

/**
 * Sends a message and the assistant's reply. With `Accept: text/event-stream` the reply streams
 * as Server-Sent Events (start, status, text, card, done); otherwise it comes back as one JSON
 * object when finished, for clients that cannot read a stream. Refusals before the reply starts
 * (assistant off, daily limit, chat busy ...) are plain HTTP errors with a `code`.
 */
export const sendMessage = async (req, res, next) => {
  let prepared;
  try {
    prepared = await chatService().prepare(req.user, req.body);
  } catch (error) {
    return next(error);
  }

  // Closing the chat (or the connection dropping) stops the reply and frees the chat.
  const stop = new AbortController();
  res.on('close', () => { if (!res.writableEnded) stop.abort(); });
  noStore(res);

  if (!String(req.get('accept') || '').includes('text/event-stream')) {
    let done = null;
    const emit = (event, data) => { if (event === 'done') done = data; };
    await chatService().reply(req.user, prepared, { emit, signal: stop.signal });
    if (res.writableEnded || res.destroyed) return undefined;
    return res.json({ conversationId: prepared.conversation.id, title: prepared.conversation.title, ...done });
  }

  res.status(200);
  res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const send = (event, data) => {
    if (!res.writableEnded && !res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  // Keeps proxies and load balancers from closing a quiet connection while lookups run.
  const heartbeat = setInterval(() => { if (!res.writableEnded && !res.destroyed) res.write(': keep-alive\n\n'); }, HEARTBEAT_MS);
  try {
    await chatService().reply(req.user, prepared, { emit: send, signal: stop.signal });
  } finally {
    clearInterval(heartbeat);
    if (!res.writableEnded) res.end();
  }
  return undefined;
};
