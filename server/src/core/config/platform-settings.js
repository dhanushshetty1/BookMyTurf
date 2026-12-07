// Platform rules the super admin can change from the admin dashboard.
// Each rule has a default (from the environment, as before), and an optional override saved in
// the PlatformSetting table. Overrides are cached in memory so reading a rule never queries the
// database; every server process reloads them once a minute, and at once after a change it makes.
import prisma from './db.js';
import { logger } from './logger.js';

const envNumber = (name, fallback) => {
  const value = Number(process.env[name]);
  return process.env[name] !== undefined && process.env[name] !== '' && Number.isFinite(value) ? value : fallback;
};

/** An app version as one number: "1.2.3" is 10203 (minor and patch below 100). 0 means none. */
export const versionNumber = (text) => {
  const match = /^\s*(\d{1,2})\.(\d{1,2})(?:\.(\d{1,2}))?\s*$/.exec(String(text ?? ''));
  return match ? Number(match[1]) * 10_000 + Number(match[2]) * 100 + Number(match[3] || 0) : null;
};
/** 10203 → "1.2.3". */
export const versionText = (value) => `${Math.floor(value / 10_000)}.${Math.floor(value / 100) % 100}.${value % 100}`;

/**
 * The editable rules: label, unit, allowed range and default. A `toggle` is on/off, saved as 1 or 0.
 * A rule with `choices` is one of a list, saved as the index of the choice. A `version` rule is an
 * app version saved as one number (see versionNumber); 0 means off.
 */
export const PLATFORM_SETTINGS = {
  bookingWindowDays: {
    label: 'Booking window',
    help: 'How many days ahead players can see and book slots (today counts as day 1).',
    unit: 'days', min: 1, max: 30, step: 1,
    defaultValue: () => 7,
  },
  playerCancelCutoffMinutes: {
    label: 'Player cancel cutoff',
    help: 'How long before the game players can still cancel for a full refund. 0 means until the game starts.',
    unit: 'minutes', min: 0, max: 2880, step: 1,
    defaultValue: () => Math.max(0, envNumber('PLAYER_CANCEL_CUTOFF_MINUTES', 0)),
  },
  playerReschedulesPerBooking: {
    label: 'Free reschedules per booking',
    help: 'How many times a player can reschedule a booking to another free time at the same venue and price, at no charge. Allowed until the cancel cutoff. 0 turns rescheduling off.',
    unit: 'times', min: 0, max: 5, step: 1,
    defaultValue: () => 1,
  },
  platformCommissionPercent: {
    label: 'Platform fee',
    help: 'The share of each online payment the platform keeps. Applies to new payments only.',
    unit: '%', min: 0, max: 30, step: 0.5,
    defaultValue: () => envNumber('PLATFORM_COMMISSION_PERCENT', 3),
  },
  roundOfferPrices: {
    label: 'Prices ending in 9',
    help: 'After a % offer, the price players pay is rounded down to end in 9 (Rs 600 becomes Rs 599). At most Rs 9 more off, and never past an offer\'s Rs limit.',
    unit: 'on/off', min: 0, max: 1, step: 1, toggle: true,
    defaultValue: () => 1,
  },
  minAppVersion: {
    label: 'Oldest app version allowed',
    help: 'Phones on an older app version must update before they can use the app: they see an "update needed" screen with a link to the store (saved entry passes still open). Written like 1.2.0. Off lets every version in. The website is always up to date.',
    unit: 'version', min: 0, max: 999_999, step: 1, version: true,
    defaultValue: () => versionNumber(process.env.MIN_APP_VERSION) || 0,
  },
  // The in-app assistant (server/src/modules/chat). It also needs ANTHROPIC_API_KEY on the server.
  chatEnabled: {
    label: 'Assistant',
    help: 'The chat assistant in the website and app. Off hides it for everyone straight away.',
    unit: 'on/off', min: 0, max: 1, step: 1, toggle: true,
    defaultValue: () => (envNumber('CHAT_ENABLED', 1) ? 1 : 0),
  },
  chatModel: {
    label: 'Assistant model',
    help: 'The Claude model that answers. New chats use it; open chats keep the model they started with.',
    // The index is saved. Keep in the same order as CHAT_MODELS in modules/chat/chat.config.js.
    choices: ['Claude Opus 5.5', 'Claude Sonnet 5.5', 'Claude Haiku 5.5'],
    unit: 'model', min: 0, max: 2, step: 1,
    defaultValue: () => 0,
  },
  chatMessagesPerUserPerDay: {
    label: 'Assistant messages per person',
    help: 'How many messages one account can send the assistant each day (India time).',
    unit: 'messages', min: 1, max: 500, step: 1,
    defaultValue: () => 40,
  },
  chatDailyBudgetRs: {
    label: 'Assistant daily spend limit',
    help: 'When the estimated cost of today\'s answers reaches this, the assistant rests until tomorrow. 0 means no limit.',
    unit: 'Rs', min: 0, max: 100000, step: 1,
    defaultValue: () => 500,
  },
};

const RELOAD_MS = 60_000;
let overrides = new Map();
let reloadTimer = null;

/** The current value of a rule (override, else default). Never touches the database. */
export const getPlatformSetting = (key) => {
  const definition = PLATFORM_SETTINGS[key];
  if (!definition) throw new Error(`Unknown platform setting: ${key}`);
  return overrides.has(key) ? overrides.get(key) : definition.defaultValue();
};

/** Every rule with its value and whether it is the default, for the admin dashboard. */
export const describePlatformSettings = () => Object.entries(PLATFORM_SETTINGS).map(([key, d]) => ({
  key, label: d.label, help: d.help, unit: d.unit, min: d.min, max: d.max, step: d.step, toggle: Boolean(d.toggle),
  ...(d.choices ? { choices: d.choices } : {}),
  ...(d.version ? { version: true } : {}),
  value: getPlatformSetting(key), defaultValue: d.defaultValue(), isDefault: !overrides.has(key),
}));

/** A rule's value as people read it: "On", "Claude Opus 5.5", "7 days". */
export const settingValueText = (key, value) => {
  const d = PLATFORM_SETTINGS[key];
  if (d.toggle) return value ? 'On' : 'Off';
  if (d.choices) return d.choices[value] ?? String(value);
  if (d.version) return value ? versionText(value) : 'Off';
  if (d.unit === 'Rs') return key === 'chatDailyBudgetRs' && !value ? 'No limit' : `Rs ${value}`;
  if (d.unit === '%') return `${value}%`;
  return `${value} ${d.unit}`;
};

/** Why a value is not allowed for a rule, or null when it is fine. */
export const settingProblem = (key, value) => {
  const d = PLATFORM_SETTINGS[key];
  if (!d) return `Unknown setting: ${key}`;
  if (typeof value !== 'number' || !Number.isFinite(value)) return `${d.label} must be a number.`;
  if (value < d.min || value > d.max) return d.version ? `${d.label} must be a version like 1.2.0, or off.` : `${d.label} must be between ${d.min} and ${d.max} ${d.unit}.`;
  if (d.step >= 1 && !Number.isInteger(value)) return `${d.label} must be a whole number.`;
  if (d.version && value && (Math.floor(value / 100) % 100 > 99 || value % 100 > 99)) return `${d.label} must be a version like 1.2.0.`;
  return null;
};

/** Read the saved overrides into the cache (rows for unknown or out-of-range rules are ignored). */
export const loadPlatformSettings = async (client = prisma) => {
  const rows = await client.platformSetting.findMany();
  const next = new Map();
  for (const row of rows) if (!settingProblem(row.key, row.value)) next.set(row.key, row.value);
  overrides = next;
};

/** Load now, then keep reloading in the background (other server processes may change a rule). */
export const startPlatformSettingsRefresh = async () => {
  try { await loadPlatformSettings(); } catch (error) { logger.error('Could not load platform settings; using defaults', error); }
  if (reloadTimer) return;
  reloadTimer = setInterval(() => { loadPlatformSettings().catch((error) => logger.error('Platform settings reload failed', error)); }, RELOAD_MS);
  reloadTimer.unref?.();
};

export const stopPlatformSettingsRefresh = () => {
  if (reloadTimer) clearInterval(reloadTimer);
  reloadTimer = null;
};

/** Use these values in this process right away (after saving them). A null value goes back to the default. */
export const applyPlatformSettings = (values) => {
  const next = new Map(overrides);
  for (const [key, value] of Object.entries(values)) {
    if (value === null) next.delete(key);
    else next.set(key, value);
  }
  overrides = next;
};
