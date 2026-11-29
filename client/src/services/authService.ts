import api from './api';

/** The signed-in account as /auth/profile returns it. */
export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'USER' | 'OWNER' | 'ADMIN' | 'SUPER_ADMIN';
  phone?: string | null;
  createdAt?: string;
}

export const authService = {
  login: async (credentials: { email: string; password: string }) => {
    const response = await api.post('/auth/login', credentials);
    return response.data;
  },
  
  register: async (userData: { name: string; email: string; password: string; phone?: string }) => {
    const response = await api.post('/auth/register', userData);
    return response.data;
  },

  verifyEmail: async (data: { email: string; code: string }) => (await api.post('/auth/verify-email', data)).data,

  resendEmailVerification: async (email: string) => (await api.post('/auth/resend-verification', { email })).data,

  getProfile: async (): Promise<UserProfile> => {
    const response = await api.get('/auth/profile');
    return response.data;
  },

  /** Your own name and phone (email can't be changed); returns the updated profile. */
  updateProfile: async (data: { name?: string; phone?: string }): Promise<UserProfile> => (await api.patch('/auth/profile', data)).data,

  /** Returns a fresh token for this device: the server signs every other device out. */
  changePassword: async (data: { currentPassword: string; newPassword: string }): Promise<{ message: string; token: string }> => (await api.post('/auth/change-password', data)).data,

  /** Forgot password: emails a code. Same answer whether or not the email has an account. */
  requestPasswordReset: async (email: string): Promise<{ message: string; resendInSeconds: number }> => (await api.post('/auth/forgot-password', { email })).data,

  /** Forgot password: the emailed code and a new password. Returns a signed-in session. */
  resetPassword: async (data: { email: string; code: string; newPassword: string }) => (await api.post('/auth/reset-password', data)).data,
};
