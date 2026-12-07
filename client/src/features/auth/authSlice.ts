import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'USER' | 'OWNER' | 'ADMIN' | 'SUPER_ADMIN';
  token: string;
}

const readStoredUser = (): AuthUser | null => {
  try {
    const rawUser = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    if (!rawUser || !token) {
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      return null;
    }
    const user: unknown = JSON.parse(rawUser);
    if (!user || typeof user !== 'object') throw new Error('Stored user data is invalid');
    const candidate = user as Partial<AuthUser>;
    if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string'
      || typeof candidate.email !== 'string'
      || !['USER', 'OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(candidate.role || '')) {
      throw new Error('Stored user data is invalid');
    }
    return { ...candidate, role: candidate.role as AuthUser['role'], token } as AuthUser;
  } catch {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    return null;
  }
};

const storedUser = readStoredUser();
const initialState: AuthState = {
  user: storedUser,
  isAuthenticated: Boolean(storedUser),
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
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

export const { loginSuccess, logout } = authSlice.actions;
export default authSlice.reducer;
