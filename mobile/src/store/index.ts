import { configureStore, createListenerMiddleware, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { useDispatch, useSelector, type TypedUseSelectorHook } from 'react-redux';
import { clearSession, persistSession, type AuthUser } from '../lib/session';

interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  hydrated: boolean;
}

const initialState: AuthState = { user: null, isAuthenticated: false, hydrated: false };

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    hydrate: (state, action: PayloadAction<AuthUser | null>) => {
      state.user = action.payload;
      state.isAuthenticated = Boolean(action.payload);
      state.hydrated = true;
    },
    loginSuccess: (state, action: PayloadAction<AuthUser>) => {
      state.user = action.payload;
      state.isAuthenticated = true;
    },
    logout: (state) => {
      state.user = null;
      state.isAuthenticated = false;
    },
  },
});

export const { hydrate, loginSuccess, logout } = authSlice.actions;

const authPersistence = createListenerMiddleware();
authPersistence.startListening({
  actionCreator: loginSuccess,
  effect: ({ payload }) => persistSession(payload).catch((error) => console.error('Could not persist session', error)),
});
authPersistence.startListening({
  actionCreator: logout,
  effect: () => clearSession().catch((error) => console.error('Could not clear session', error)),
});

export const store = configureStore({
  reducer: { auth: authSlice.reducer },
  middleware: (getDefault) => getDefault().prepend(authPersistence.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
