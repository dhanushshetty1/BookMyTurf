// The only file that talks to Claude (the Anthropic SDK). Everything else in the chat module uses
// the small provider interface below, so the model vendor can change, and tests use a fake.
//
// provider.streamTurn({ model, system, tools, messages, signal, userKey, onText, onToolStart })
//   → { content, text, toolUses: [{ id, name, input }], stopReason, usage, servedBy }
//   throws ProviderError with `kind`: busy | auth | bad_request | connection | aborted | failed
import crypto from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { LIMITS, modelInfo } from '../chat.config.js';

export class ProviderError extends Error {
  constructor(kind, message, cause) {
    super(message);
    this.name = 'ProviderError';
    this.kind = kind;
    this.cause = cause;
  }
}

/** The SDK's error as one of our kinds (most specific first). */
const classify = (error) => {
  if (error instanceof ProviderError) return error;
  if (error instanceof Anthropic.APIUserAbortError) return new ProviderError('aborted', 'Reply stopped', error);
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new ProviderError('auth', 'Claude refused the API key', error);
  }
  if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.OverloadedError || error instanceof Anthropic.InternalServerError) {
    return new ProviderError('busy', 'Claude is busy', error);
  }
  if (error instanceof Anthropic.BadRequestError || error instanceof Anthropic.NotFoundError) {
    return new ProviderError('bad_request', 'Claude rejected the request', error);
  }
  if (error instanceof Anthropic.APIConnectionError) return new ProviderError('connection', 'Could not reach Claude', error);
  if (error instanceof Anthropic.APIError) return new ProviderError('failed', `Claude error ${error.status}`, error);
  // Not an API error: a tool input the stream could not parse, or the connection dropped mid-stream.
  return new ProviderError('connection', 'The reply stream broke off', error);
};

/** An id for Claude's abuse checks that is not the account id itself. */
const userKeyOf = (userId) => crypto.createHash('sha256').update(`bookmyturf-chat:${userId}`).digest('hex').slice(0, 32);

/** Text, tool calls and usage out of a finished message. */
const summarize = (message) => {
  const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const toolUses = message.content
    .filter((b) => b.type === 'tool_use')
    .map((b) => ({ id: b.id, name: b.name, input: b.input }));
  const u = message.usage || {};
  return {
    content: message.content,
    text,
    toolUses,
    stopReason: message.stop_reason,
    servedBy: message.model,
    usage: {
      input: u.input_tokens || 0,
      output: u.output_tokens || 0,
      cacheRead: u.cache_read_input_tokens || 0,
      cacheWrite: u.cache_creation_input_tokens || 0,
    },
  };
};

/** The Claude provider, or null when no API key is configured (the assistant then reports itself off). */
export const createClaudeProvider = ({ apiKey = process.env.ANTHROPIC_API_KEY, client = null } = {}) => {
  if (!client && !apiKey?.trim()) return null;
  // The SDK retries 429 / 5xx / dropped connections twice with backoff before giving up.
  const anthropic = client || new Anthropic({ apiKey: apiKey.trim(), maxRetries: 2, timeout: LIMITS.replyTimeoutMs });

  return {
    name: 'claude',
    async streamTurn({ model, system, tools, messages, signal, userId, toolChoice = null, onText = () => {}, onToolStart = () => {} }) {
      const params = {
        model,
        max_tokens: LIMITS.maxTokens,
        system,
        // Lookups stream their input as it is written; every input is validated before it runs.
        tools: tools.map((tool) => ({ ...tool, eager_input_streaming: true })),
        ...(toolChoice ? { tool_choice: toolChoice } : {}),
        messages,
        // Thinking is adaptive (the default). Chat answers are short lookups: low effort keeps them fast.
        output_config: { effort: 'low' },
        // Caches the system prompt, tools and history from turn to turn.
        cache_control: { type: 'ephemeral' },
        metadata: { user_id: userKeyOf(userId) },
        // When the model declines a request, the API answers with a fallback model in the same call.
        ...(modelInfo(model).fallbacks ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
      };

      // A stream that broke before any text was shown is tried once more (the user saw nothing).
      for (let attempt = 0; ; attempt += 1) {
        let shownText = false;
        try {
          const stream = anthropic.beta.messages.stream(params, { signal });
          stream.on('text', (delta) => { shownText = true; onText(delta); });
          stream.on('streamEvent', (event) => {
            if (event.type === 'content_block_start' && event.content_block.type === 'tool_use') onToolStart(event.content_block.name);
          });
          return summarize(await stream.finalMessage());
        } catch (error) {
          const failure = classify(error);
          if (signal?.aborted) throw new ProviderError('aborted', 'Reply stopped', error);
          if (failure.kind === 'connection' && !shownText && attempt === 0 && !(error instanceof Anthropic.APIError)) continue;
          throw failure;
        }
      }
    },
  };
};
