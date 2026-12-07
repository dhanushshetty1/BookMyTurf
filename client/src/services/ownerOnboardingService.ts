import api from './api';
import type { OwnerApplicationView } from '../utils/ownerApplication';

export const ownerOnboardingService = {
  apply: async (application: { name: string; email: string; phone: string; turfName: string; turfLocation: string; message?: string }) => (await api.post('/owner-onboarding/applications', application)).data,
  invitationDetails: async (token: string) => (await api.get(`/owner-onboarding/invitations/${encodeURIComponent(token)}`)).data,
  completeRegistration: async (token: string, password?: string) => {
    const response = await api.post('/owner-onboarding/invitations/complete', { token, password });
    if (response.data.token) localStorage.setItem('token', response.data.token);
    return response.data;
  },
  /** Where an application stands (the id came back when it was sent). */
  status: async (id: string): Promise<OwnerApplicationView> => (await api.get(`/owner-onboarding/applications/${encodeURIComponent(id)}`)).data,
};
