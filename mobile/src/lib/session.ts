import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type Role = 'USER' | 'OWNER' | 'ADMIN' | 'SUPER_ADMIN';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  token: string;
}

const TOKEN_KEY = 'turfarena.token';
const USER_KEY = 'turfarena.user';
const ONBOARDING_KEY = 'turfarena:onboarding-complete';
const ROLES: Role[] = ['USER', 'OWNER', 'ADMIN', 'SUPER_ADMIN'];

// In-memory token used by the API client (SecureStore is async).
let currentToken: string | null = null;
export const getToken = () => currentToken;
export const setToken = (token: string | null) => { currentToken = token; };

export const persistSession = async (user: AuthUser) => {
  currentToken = user.token;
  const { token, ...profile } = user;
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(profile));
};

export const clearSession = async () => {
  currentToken = null;
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  await SecureStore.deleteItemAsync(USER_KEY);
};

export const readStoredSession = async (): Promise<AuthUser | null> => {
  try {
    const [token, rawUser] = await Promise.all([
      SecureStore.getItemAsync(TOKEN_KEY),
      SecureStore.getItemAsync(USER_KEY),
    ]);
    if (!token || !rawUser) return null;
    const candidate = JSON.parse(rawUser) as Partial<AuthUser>;
    if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string'
      || typeof candidate.email !== 'string' || !ROLES.includes(candidate.role as Role)) {
      throw new Error('Stored user data is invalid');
    }
    currentToken = token;
    return { ...(candidate as AuthUser), token };
  } catch {
    await clearSession().catch(() => undefined);
    return null;
  }
};

export const hasCompletedOnboarding = async () => (await AsyncStorage.getItem(ONBOARDING_KEY)) === 'true';
export const completeOnboarding = () => AsyncStorage.setItem(ONBOARDING_KEY, 'true');
