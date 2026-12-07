import axios, { isCancel } from 'axios';
import { CONFIG } from '../lib/config';
import { getToken } from '../lib/session';
import { APP_VERSION, reportServerTrouble, reportUpdateRequired } from '../lib/appHealth';
import { sessionEndedFrom, type SessionEnded } from '../utils/signedOut';

const api = axios.create({
  baseURL: CONFIG.API_BASE_URL,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  // Lets the server ask old versions to update (426 APP_UPDATE_REQUIRED).
  config.headers['X-App-Version'] = APP_VERSION;
  return config;
});

// The server ends a session when the password changes or an admin signs the account out.
// The app registers what to do then (clear the stored login and say why).
// The reply says why (a password change, or TurfArena support) for the "Signed out" screen.
let onSessionEnded: ((ended: SessionEnded) => void) | null = null;
export const setSessionEndedHandler = (handler: (ended: SessionEnded) => void) => { onSessionEnded = handler; };
/** For requests made without axios (the assistant's streamed replies). */
export const notifySessionEnded = (data?: unknown) => onSessionEnded?.(sessionEndedFrom(data));
const checkSessionEnded = (status?: number, data?: any) => {
  if (status === 401 && data?.code === 'SESSION_ENDED') notifySessionEnded(data);
};

/** Old app versions and an unreachable server get their whole-app screens (lib/appHealth). */
const checkAppHealth = (status: number | undefined, data?: any) => {
  if (status === 426 && data?.code === 'APP_UPDATE_REQUIRED') reportUpdateRequired(String(data.minVersion || ''));
  else if (status === undefined || status === 502 || status === 503 || status === 504) reportServerTrouble();
};

api.interceptors.response.use(
  (response) => response,
  (error) => {
    checkSessionEnded(error?.response?.status, error?.response?.data);
    // A request the app cancelled itself is not a sign of trouble.
    if (!isCancel(error)) checkAppHealth(error?.response?.status, error?.response?.data);
    return Promise.reject(error);
  },
);

/** A picked local image to upload as multipart form data. */
export type UploadFile = { uri: string; name: string; type: string };

export type MultipartValue = string | number | boolean | null | undefined | UploadFile | (string | UploadFile)[];

const isUploadFile = (value: unknown): value is UploadFile =>
  Boolean(value && typeof value === 'object' && 'uri' in (value as object));

const UPLOAD_TIMEOUT_MS = 120_000;

/**
 * Sends multipart/form-data (text fields + picked images) with XMLHttpRequest.
 *
 * Not `fetch`: since Expo SDK 52 the global fetch is `expo/fetch`, which throws
 * "Unsupported FormDataPart implementation" for React Native file parts shaped
 * `{ uri, name, type }`. React Native's own XMLHttpRequest streams those files
 * natively (it's what axios uses for every other request).
 */
export const sendMultipart = <T = any>(method: 'POST' | 'PUT', path: string, fields: Record<string, MultipartValue>): Promise<T> => {
  const body = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    const values = Array.isArray(value) ? value : [value];
    values.forEach((item) => {
      if (isUploadFile(item)) body.append(key, item as any);
      else body.append(key, String(item));
    });
  });

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `${CONFIG.API_BASE_URL}${path}`);
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    xhr.setRequestHeader('Accept', 'application/json');
    const token = getToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('X-App-Version', APP_VERSION);
    // No Content-Type: XHR sets multipart/form-data with the correct boundary itself.

    xhr.onload = () => {
      let data: any = null;
      try { data = xhr.responseText ? JSON.parse(xhr.responseText) : null; } catch { data = { message: xhr.responseText }; }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data as T);
        return;
      }
      checkSessionEnded(xhr.status, data);
      checkAppHealth(xhr.status, data);
      // Mirror axios' error shape so screens can read err.response.data.message.
      const error: any = new Error(data?.message || `Request failed with status ${xhr.status}`);
      error.response = { status: xhr.status, data };
      reject(error);
    };
    // Same message axios uses, so apiErrorMessage explains it consistently.
    xhr.onerror = () => { reportServerTrouble(); reject(new Error('Network Error')); };
    xhr.ontimeout = () => reject(new Error('The upload timed out. Try fewer or smaller photos.'));
    xhr.send(body);
  });
};

/** "body.contactNumber" → "Contact number". */
const humanizeField = (field: string) => {
  const last = field.split('.').pop() || field;
  const words = last.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Extracts a user-facing message from an API error. */
export const apiErrorMessage = (err: any, fallback: string) => {
  const data = err?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length) {
    // Validation errors arrive as { field: 'body.contactNumber', message }; name the field.
    return data.errors
      .map((item: any) => (item.field ? `${humanizeField(item.field)}: ${item.message}` : item.message))
      .filter(Boolean)
      .join('\n') || fallback;
  }
  if (data?.message) return String(data.message);
  if (err?.message === 'Network Error') {
    return __DEV__
      ? 'Cannot reach the server. Check that the API is running and reachable from this device.'
      : 'Cannot reach TurfArena. Check your internet connection and try again.';
  }
  if (err?.code === 'ECONNABORTED') return 'The server took too long to respond. Please try again.';
  // Unexpected client-side failure: show the technical reason to developers only.
  if (__DEV__ && err?.message && err.message !== fallback) {
    console.warn(fallback, err);
    return `${fallback} (${err.message})`;
  }
  return fallback;
};

export default api;
