/**
 * Whether TurfArena can be used right now, for the whole-app screens: "Back soon"
 * (design/more-moments 27) when the server can't be reached although the phone is online,
 * "You're offline" (design/gate-and-account-moments 33) when the phone itself has no connection,
 * and "Gear up" (28) when this app version is older than the oldest version the super admin
 * allows. The API client reports trouble here; AppHealthGate shows the screens.
 */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { CONFIG, WEB_URL } from './config';
import { versionNumber } from '../utils/appVersion';

/** This app's version (app.json "version"), sent with every request as X-App-Version. */
export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';

export type AppHealth = { kind: 'ok' } | { kind: 'down' } | { kind: 'offline' } | { kind: 'update'; minVersion: string };

let health: AppHealth = { kind: 'ok' };
const listeners = new Set<() => void>();
const set = (next: AppHealth) => {
  health = next;
  listeners.forEach((notify) => notify());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const useAppHealth = () => useSyncExternalStore(subscribe, () => health);

/** Where to update the app: the store for this phone (iOS needs EXPO_PUBLIC_IOS_STORE_URL once listed). */
export const STORE_URL = Platform.OS === 'ios'
  ? process.env.EXPO_PUBLIC_IOS_STORE_URL || WEB_URL || 'https://apps.apple.com/'
  : `https://play.google.com/store/apps/details?id=${Constants.expoConfig?.android?.package || 'in.co.turfarena.app'}`;
export const STORE_NAME = Platform.OS === 'ios' ? 'App Store' : 'Google Play';

const withTimeout = async (url: string, init: RequestInit = {}, ms = 6000) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

/** The server's own status check; null when it can't be reached or isn't ready. */
async function serverStatus(): Promise<{ minAppVersion: string | null } | null> {
  try {
    const response = await withTimeout(`${CONFIG.API_BASE_URL}/system/status`, { headers: { 'X-App-Version': APP_VERSION } });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/** Whether the phone itself is online (a tiny reply from a public check page; nothing is sent about the user). */
async function phoneOnline() {
  try {
    const response = await withTimeout('https://clients3.google.com/generate_204', { method: 'HEAD' }, 5000);
    return response.status === 204 || response.ok;
  } catch {
    return false;
  }
}

const tooOld = (minVersion: string | null | undefined) => {
  const minimum = versionNumber(minVersion);
  const mine = versionNumber(APP_VERSION);
  return minimum !== null && mine !== null && mine < minimum;
};

/** The server said this version must update (a 426 reply, or the status check). */
export const reportUpdateRequired = (minVersion: string) => set({ kind: 'update', minVersion });

let checking: Promise<void> | null = null;
let quietUntil = 0;

/**
 * A request failed without an answer, or with 502/503/504. Shows "Back soon" when the server
 * really is down and the phone is online, and "You're offline" when the phone has no connection.
 */
export function reportServerTrouble() {
  if (health.kind !== 'ok' || Date.now() < quietUntil) return;
  checking ??= (async () => {
    const status = await serverStatus();
    if (status || health.kind !== 'ok') return;
    set({ kind: await phoneOnline() ? 'down' : 'offline' });
  })().finally(() => { checking = null; });
}

/**
 * Ask again now; closes "Back soon" or "You're offline" when the server answers (or turns
 * "offline" into "Back soon" when the phone is back but the server isn't). Returns whether it is back.
 */
export async function recheckServer(): Promise<boolean> {
  const status = await serverStatus();
  if (!status) {
    if (health.kind === 'offline' && await phoneOnline()) set({ kind: 'down' });
    return false;
  }
  if (tooOld(status.minAppVersion)) set({ kind: 'update', minVersion: status.minAppVersion! });
  else if (health.kind === 'down' || health.kind === 'offline') set({ kind: 'ok' });
  return true;
}

/** The person closed "Back soon" or "You're offline": leave them with what is saved for a minute before asking again. */
export function dismissServerDown() {
  quietUntil = Date.now() + 60_000;
  if (health.kind === 'down' || health.kind === 'offline') set({ kind: 'ok' });
}

/** On launch: is this version still allowed? (Every request checks too.) */
export async function checkAppVersion() {
  const status = await serverStatus();
  if (status && tooOld(status.minAppVersion)) set({ kind: 'update', minVersion: status.minAppVersion! });
}
