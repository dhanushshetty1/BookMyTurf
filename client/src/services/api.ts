import axios from 'axios';
import { CONFIG } from '../config';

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
let onSessionEnded: (() => void) | null = null;
export const setSessionEndedHandler = (handler: () => void) => { onSessionEnded = handler; };

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && error.response?.data?.code === 'SESSION_ENDED') onSessionEnded?.();
    return Promise.reject(error);
  }
);

export default api;
