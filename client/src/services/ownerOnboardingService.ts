import api from './api';

export const ownerOnboardingService = {
  apply: async (application: { name: string; email: string; phone: string; turfName: string; turfLocation: string; message?: string }) => (await api.post('/owner-onboarding/applications', application)).data,
  invitationDetails: async (token: string) => (await api.get(`/owner-onboarding/invitations/${encodeURIComponent(token)}`)).data,
  completeRegistration: async (token: string, password?: string) => {
    const response = await api.post('/owner-onboarding/invitations/complete', { token, password });
    if (response.data.token) localStorage.setItem('token', response.data.token);
    return response.data;
  },
};
