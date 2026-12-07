// Gemini stand-in for claude.provider.js, for free testing (CHAT_PROVIDER=gemini). Same
// streamTurn() contract: saved chats stay in Claude's format and are converted on each call.
// Chats made with Gemini cannot be continued on Claude (tool calls carry Gemini's `signature`).
import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { LIMITS } from '../chat.config.js';
import { ProviderError } from './claude.provider.js';

const BLOCKED = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION']);

const classify = (error, signal) => {
  if (error instanceof ProviderError) return error;
  if (signal?.aborted || error?.name === 'AbortError') return new ProviderError('aborted', 'Reply stopped', error);
  const status = Number(error?.status ?? error?.code);
  // Gemini answers a bad key with a 400, so the message is checked too.
  if (status === 401 || status === 403 || /API key/i.test(error?.message || '')) return new ProviderError('auth', 'Gemini refused the API key', error);
  if (status === 429 || status >= 500) return new ProviderError('busy', 'Gemini is busy', error);
  if (status === 400 || status === 404) return new ProviderError('bad_request', 'Gemini rejected the request', error);
  if (status) return new ProviderError('failed', `Gemini error ${status}`, error);
  return new ProviderError('connection', 'Could not reach Gemini', error);
};

const textOf = (content) => (typeof content === 'string' ? content : content.map((b) => b.text ?? '').join(''));

/** Saved messages (Claude format) as Gemini contents; same-role neighbours are merged. */
export const toContents = (messages) => {
  const toolNames = new Map();
  const out = [];
  const push = (role, parts) => {
    if (!parts.length) return;
    const last = out.at(-1);
    if (last?.role === role) last.parts.push(...parts);
    else out.push({ role, parts });
  };
  for (const m of messages) {
    if (m.role === 'system') {
      push('user', [{ text: `(Note from the app, not from the person) ${textOf(m.content)}` }]);
    } else if (typeof m.content === 'string') {
      push(m.role === 'assistant' ? 'model' : 'user', [{ text: m.content }]);
    } else if (m.role === 'assistant') {
      push('model', m.content.flatMap((b) => {
        if (b.type === 'text' && b.text) return [{ text: b.text }];
        if (b.type === 'tool_use') {
          toolNames.set(b.id, b.name);
          return [{ functionCall: { name: b.name, args: b.input }, ...(b.signature ? { thoughtSignature: b.signature } : {}) }];
        }
        return [];
      }));
    } else {
      push('user', m.content.flatMap((b) => {
        if (b.type === 'text') return [{ text: b.text }];
        if (b.type === 'tool_result') {
          const output = textOf(b.content);
          return [{ functionResponse: { name: toolNames.get(b.tool_use_id), response: b.is_error ? { error: output } : { output } } }];
        }
        return [];
      }));
    }
  }
  return out;
};

/** The Gemini provider, or null when no GEMINI_API_KEY is set. */
export const createGeminiProvider = ({
  apiKey = process.env.GEMINI_API_KEY,
  model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
} = {}) => {
  if (!apiKey?.trim()) return null;
  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });

  return {
    name: 'gemini',
    model,
    async streamTurn({ system, tools, messages, signal, toolChoice = null, onText = () => {}, onToolStart = () => {} }) {
      let text = '';
      let finish = null;
      let blocked = false;
      let usage = {};
      const calls = [];
      try {
        const stream = await ai.models.generateContentStream({
          model,
          contents: toContents(messages),
          config: {
            systemInstruction: system.map((b) => b.text).join('\n\n'),
            tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.input_schema })) }],
            toolConfig: { functionCallingConfig: { mode: toolChoice?.type === 'none' ? 'NONE' : 'AUTO' } },
            maxOutputTokens: LIMITS.maxTokens,
            abortSignal: signal,
          },
        });
        for await (const chunk of stream) {
          if (chunk.promptFeedback?.blockReason) blocked = true;
          const candidate = chunk.candidates?.[0];
          for (const part of candidate?.content?.parts ?? []) {
            if (part.thought) continue;
            if (part.functionCall) {
              onToolStart(part.functionCall.name);
              calls.push({ id: `toolu_gem_${crypto.randomUUID()}`, name: part.functionCall.name, input: part.functionCall.args ?? {}, signature: part.thoughtSignature });
            } else if (part.text) {
              text += part.text;
              onText(part.text);
            }
          }
          if (candidate?.finishReason) finish = candidate.finishReason;
          if (chunk.usageMetadata) usage = chunk.usageMetadata;
        }
      } catch (error) {
        throw classify(error, signal);
      }
      if (signal?.aborted) throw new ProviderError('aborted', 'Reply stopped');

      const content = [
        ...(text ? [{ type: 'text', text }] : []),
        ...calls.map(({ id, name, input, signature }) => ({ type: 'tool_use', id, name, input, ...(signature ? { signature } : {}) })),
      ];
      const stopReason = blocked || BLOCKED.has(finish) ? 'refusal'
        : finish === 'MAX_TOKENS' ? 'max_tokens'
          : calls.length ? 'tool_use' : 'end_turn';
      const cached = usage.cachedContentTokenCount || 0;
      return {
        content,
        text,
        toolUses: calls.map(({ id, name, input }) => ({ id, name, input })),
        stopReason,
        servedBy: model,
        usage: {
          input: (usage.promptTokenCount || 0) - cached,
          output: (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0),
          cacheRead: cached,
          cacheWrite: 0,
        },
      };
    },
  };
};
