// Platform rules the super admin can change from the admin dashboard.
// Each rule has a default (from the environment, as before), and an optional override saved in
// the PlatformSetting table. Overrides are cached in memory so reading a rule never queries the
// database; every server process reloads them once a minute, and at once after a change it makes.
import prisma from './db.js';

const envNumber = (name, fallback) => {
  const value = Number(process.env[name]);
  return process.env[name] !== undefined && process.env[name] !== '' && Number.isFinite(value) ? value : fallback;
};

/** The editable rules: label, unit, allowed range and default. */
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
  platformCommissionPercent: {
    label: 'Platform fee',
    help: 'The share of each online payment the platform keeps. Applies to new payments only.',
    unit: '%', min: 0, max: 30, step: 0.5,
    defaultValue: () => envNumber('PLATFORM_COMMISSION_PERCENT', 3),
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
  key, label: d.label, help: d.help, unit: d.unit, min: d.min, max: d.max, step: d.step,
  value: getPlatformSetting(key), defaultValue: d.defaultValue(), isDefault: !overrides.has(key),
}));

/** Why a value is not allowed for a rule, or null when it is fine. */
export const settingProblem = (key, value) => {
  const d = PLATFORM_SETTINGS[key];
  if (!d) return `Unknown setting: ${key}`;
  if (typeof value !== 'number' || !Number.isFinite(value)) return `${d.label} must be a number.`;
  if (value < d.min || value > d.max) return `${d.label} must be between ${d.min} and ${d.max} ${d.unit}.`;
  if (d.step >= 1 && !Number.isInteger(value)) return `${d.label} must be a whole number.`;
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
  try { await loadPlatformSettings(); } catch (error) { console.error('Could not load platform settings; using defaults.', error); }
  if (reloadTimer) return;
  reloadTimer = setInterval(() => { loadPlatformSettings().catch((error) => console.error('Platform settings reload failed', error)); }, RELOAD_MS);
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
