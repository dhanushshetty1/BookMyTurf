// A provider that plays back scripted replies, for tests (no network, no cost).
// Each script step is either a reply { text?, toolUses?: [{ name, input }], stopReason? },
// a function (request) => reply, or an Error to throw. `calls` records every request.
import { ProviderError } from './claude.provider.js';

let nextId = 0;

export const createFakeProvider = (script = []) => {
  const steps = [...script];
  const calls = [];
  return {
    name: 'fake',
    calls,
    remaining: () => steps.length,
    async streamTurn(request) {
      calls.push(structuredClone({ model: request.model, system: request.system, tools: request.tools, messages: request.messages }));
      const step = steps.shift();
      if (!step) throw new Error('Fake provider: no scripted reply left');
      if (request.signal?.aborted) throw new ProviderError('aborted', 'Reply stopped');
      if (step instanceof Error) throw step;
      const reply = typeof step === 'function' ? await step(request) : step;
      if (reply instanceof Error) throw reply;
      const text = reply.text || '';
      if (text) for (const piece of text.match(/.{1,12}/gs)) request.onText?.(piece);
      const toolUses = (reply.toolUses || []).map((t) => ({ id: t.id || `toolu_fake_${(nextId += 1)}`, name: t.name, input: t.input || {} }));
      for (const t of toolUses) request.onToolStart?.(t.name);
      const content = [
        ...(reply.thinking ? [{ type: 'thinking', thinking: '', signature: 'fake-signature' }] : []),
        ...(text ? [{ type: 'text', text }] : []),
        ...toolUses.map((t) => ({ type: 'tool_use', id: t.id, name: t.name, input: t.input })),
      ];
      return {
        content,
        text,
        toolUses,
        stopReason: reply.stopReason || (toolUses.length ? 'tool_use' : 'end_turn'),
        servedBy: request.model,
        usage: reply.usage || { input: 1000, output: 100, cacheRead: 0, cacheWrite: 0 },
      };
    },
  };
};
