import Constants from 'expo-constants';

/**
 * Resolves the API base URL.
 *
 * Priority:
 * 1. EXPO_PUBLIC_API_URL from mobile/.env (e.g. https://api.your-domain.com/api)
 * 2. In development, the LAN IP of the machine running `expo start` (port 5000),
 *    so a phone running Expo Go can reach the local server without extra setup.
 * 3. http://localhost:5000/api (emulators / simulators only)
 */
const devHostApiUrl = (): string | null => {
  const hostUri = Constants.expoConfig?.hostUri; // e.g. "192.168.1.20:8081"
  if (!hostUri) return null;
  const host = hostUri.split(':')[0];
  if (!host) return null;
  return `http://${host}:5000/api`;
};

const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || devHostApiUrl() || 'http://localhost:5000/api').replace(/\/+$/, '');

export const IMAGE_BASE_URL = process.env.EXPO_PUBLIC_IMAGE_BASE_URL
  || (API_BASE_URL.endsWith('/api') ? API_BASE_URL.slice(0, -4) : API_BASE_URL);

/** The public website (e.g. https://turfarena.co.in), for links players can open; empty when not set. */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || '').replace(/\/+$/, '');

export const CONFIG = {
  API_BASE_URL,
  IMAGE_BASE_URL,
  WEB_URL,
  RAZORPAY_KEY_ID: process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID || '',
};

export default CONFIG;
