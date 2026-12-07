import axios from 'axios';
import { CONFIG } from '../config';
import { reportServerTrouble } from '../features/health/serverHealth';
import { sessionEndedFrom, type SessionEnded } from '../utils/signedOut';

const api = axios.create({
  baseURL: CONFIG.API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attach token to requests if it exists
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// The server ends a session when the password changes or an admin signs the account out.
// The app registers what to do then (clear the stored login, go to the login page).
// The reply says why (a password change, or TurfArena support) for the "Signed out" screen.
let onSessionEnded: ((ended: SessionEnded) => void) | null = null;
export const setSessionEndedHandler = (handler: (ended: SessionEnded) => void) => { onSessionEnded = handler; };
/** For requests made without axios (the assistant's streamed replies). */
export const notifySessionEnded = (data?: unknown) => onSessionEnded?.(sessionEndedFrom(data));

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && error.response?.data?.code === 'SESSION_ENDED') notifySessionEnded(error.response.data);
    // No answer at all, or the gateway says the server is down: maybe show "Back soon".
    const status = error.response?.status;
    if (!axios.isCancel(error) && (status === undefined || status === 502 || status === 503 || status === 504)) reportServerTrouble();
    return Promise.reject(error);
  }
);

export default api;
