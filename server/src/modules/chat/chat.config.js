// The assistant's fixed limits and the Claude models the super admin can choose from.
// Changeable rules (on/off, model, daily limits) are platform settings: core/config/platform-settings.js.
import { getPlatformSetting, PLATFORM_SETTINGS } from '../../core/config/platform-settings.js';

/**
 * The models, in the order of the `chatModel` setting's choices. Prices are US$ per million
 * tokens, used only to estimate spend for the daily limit. `fallbacks`: whether the API may
 * answer with another model when this one declines (server-side refusal fallback).
 */
export const CHAT_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5, fallbacks: true },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5, fallbacks: true },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, fallbacks: false },
];

export const LIMITS = {
  /** Longest message a person can send (characters, after trimming). */
  maxInputChars: 1000,
  /** Lookups rounds per reply before the assistant has to answer. */
  maxToolRounds: 3,
  /** Messages a person can send in one chat; then they start a new one. */
  maxTurnsPerConversation: 40,
  /** Longest one lookup may take. */
  toolTimeoutMs: 8_000,
  /** Longest a whole reply may take. */
  replyTimeoutMs: 30_000,
  /** How long a reply holds the chat's lock (a crashed reply frees it after this). */
  lockMs: 2 * 60_000,
  /** Largest lookup result sent to Claude (characters of JSON). */
  maxToolResultChars: 12_000,
  /** Chats are deleted this long after their last message. */
  retentionDays: 90,
  /** After the AI service refuses the key or the request, typing waits this long (the menu answers meanwhile). */
  providerCooldownMs: 5 * 60_000,
  /** Reply length cap (thinking included). Replies are asked to be short; this only stops runaways. */
  maxTokens: 2_000,
};

/** Rupees per US dollar, for the spend estimate (CHAT_USD_TO_INR overrides). */
export const usdToInr = () => {
  const value = Number(process.env.CHAT_USD_TO_INR);
  return Number.isFinite(value) && value > 0 ? value : 90;
};

/** The model new chats use (the super admin's choice). */
export const currentModel = () => {
  const index = getPlatformSetting('chatModel');
  return CHAT_MODELS[index] || CHAT_MODELS[0];
};

/** A model's details by id (an unknown id, e.g. a retired model, is priced like the default). */
export const modelInfo = (id) => CHAT_MODELS.find((m) => m.id === id) || { ...CHAT_MODELS[0], id };

/** Which company's API a saved model id belongs to (chats cannot move between them). */
export const providerOfModel = (id) => (String(id || '').startsWith('gemini') ? 'gemini' : 'claude');

/** Estimated US$ cost of one call from its token usage (non-Claude test models count as free). */
export const costOf = (modelId, usage) => {
  if (providerOfModel(modelId) !== 'claude') return 0;
  const m = modelInfo(modelId);
  const perToken = (rate) => rate / 1_000_000;
  return (usage.input || 0) * perToken(m.input)
    + (usage.output || 0) * perToken(m.output)
    + (usage.cacheRead || 0) * perToken(m.cacheRead)
    + (usage.cacheWrite || 0) * perToken(m.cacheWrite);
};

export const isChatSwitchedOn = () => getPlatformSetting('chatEnabled') === 1;
export const messagesPerDay = () => getPlatformSetting('chatMessagesPerUserPerDay');
export const dailyBudgetRs = () => getPlatformSetting('chatDailyBudgetRs');

// The setting's choices and this list must stay in step (checked by tests too).
if (PLATFORM_SETTINGS.chatModel.choices.length !== CHAT_MODELS.length) {
  throw new Error('chatModel choices and CHAT_MODELS differ: keep them in the same order.');
}
