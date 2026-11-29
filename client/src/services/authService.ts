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
  login: async (credentials: any) => {
    const response = await api.post('/auth/login', credentials);
    return response.data;
  },
  
  register: async (userData: any) => {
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

  changePassword: async (data: { currentPassword: string; newPassword: string }) => (await api.post('/auth/change-password', data)).data,
};
