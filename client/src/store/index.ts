import { configureStore, createListenerMiddleware } from '@reduxjs/toolkit';
import authReducer from '../features/auth/authSlice';
import { loginSuccess, logout } from '../features/auth/authSlice';
import turfReducer from '../features/turf/turfSlice';

const authPersistence = createListenerMiddleware();
authPersistence.startListening({
  actionCreator: loginSuccess,
  effect: ({ payload }) => {
    try {
      localStorage.setItem('token', payload.token);
      localStorage.setItem('user', JSON.stringify(payload));
    } catch (error) {
      console.error('Could not persist the authenticated session.', error);
    }
  },
});
authPersistence.startListening({
  actionCreator: logout,
  effect: () => {
    try {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      // The assistant's screens for this tab (they can hold bookings or, for admins, people's emails).
      Object.keys(sessionStorage).filter((key) => key.startsWith('turfarena:chat:')).forEach((key) => sessionStorage.removeItem(key));
    } catch (error) {
      console.error('Could not clear the stored session.', error);
    }
  },
});

export const store = configureStore({
  reducer: {
    auth: authReducer,
    turf: turfReducer,
  },
  middleware: (getDefaultMiddleware) => getDefaultMiddleware().prepend(authPersistence.middleware),
});

export type RootState = ReturnType<typeof store.getState>;

