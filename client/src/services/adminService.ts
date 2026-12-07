import api from './api';
import type {
  AccountDetail, AdminOverview, PageResult, PlatformSetting, VenueDetail, AssistantOverview,
} from '../pages/Admin/adminTypes';
import type { Offer, OfferInput, OwnerOfferRule } from './offerService';

/** Refund steps for player cancellations, with the policy as players read it. */
export type RefundPolicy = { steps: { hoursBefore: number; percent: number }[]; cutoffMinutes: number; preview: string[] };

type Params = Record<string, string>;
type NewAccount = { name: string; email: string; password: string; phone?: string };

/** The admin dashboard API. Lists take search/status/role/page/pageSize; changes are super admin only (except cancel). */
export const adminService = {
  overview: async (): Promise<AdminOverview> => (await api.get('/admin/overview')).data,
  assistant: async (): Promise<AssistantOverview> => (await api.get('/admin/assistant')).data,
  accounts: async (params: Params) => (await api.get('/admin/accounts', { params })).data,
  account: async (id: string): Promise<AccountDetail> => (await api.get(`/admin/accounts/${id}`)).data,
  turfs: async (params: Params) => (await api.get('/admin/turfs', { params })).data,
  turf: async (id: string): Promise<VenueDetail> => (await api.get(`/admin/turfs/${id}`)).data,
  bookings: async (params: Params) => (await api.get('/admin/bookings', { params })).data,
  payments: async (params: Params) => (await api.get('/admin/payments', { params })).data,
  activity: async (params: Params) => (await api.get('/admin/activity', { params })).data,
  ownerApplications: async (params: Params) => (await api.get('/admin/owner-applications', { params })).data,
  settings: async (): Promise<PlatformSetting[]> => (await api.get('/admin/settings')).data,

  /** Development servers activate the owner at once (`activatedDirectly`, with a password for new accounts); otherwise a link is emailed. */
  inviteOwnerApplicant: async (id: string): Promise<{ activatedDirectly?: boolean; email: string; password?: string | null }> => (await api.post(`/admin/owner-applications/${id}/invite`)).data,
  rejectOwnerApplicant: async (id: string, reviewNote?: string) => (await api.post(`/admin/owner-applications/${id}/reject`, { reviewNote })).data,
  createAdmin: async (data: NewAccount) => (await api.post('/admin/admins', data)).data,
  createOwner: async (data: NewAccount) => (await api.post('/admin/owners', data)).data,
  setAccountStatus: async (id: string, isActive: boolean) => (await api.patch(`/admin/accounts/${id}/status`, { isActive })).data,
  changeRole: async (id: string, role: 'USER' | 'OWNER' | 'ADMIN') => (await api.patch(`/admin/accounts/${id}/role`, { role })).data,
  resetPassword: async (id: string): Promise<{ email: string; temporaryPassword: string }> => (await api.post(`/admin/accounts/${id}/reset-password`)).data,
  sendResetCode: async (id: string): Promise<{ email: string }> => (await api.post(`/admin/accounts/${id}/send-reset-code`)).data,
  signOutEverywhere: async (id: string): Promise<{ email: string }> => (await api.post(`/admin/accounts/${id}/sign-out`)).data,
  deleteAccount: async (id: string) => (await api.delete(`/admin/accounts/${id}`)).data,
  cancelBooking: async (id: string) => (await api.post(`/admin/bookings/${id}/cancel`)).data,
  setTurfStatus: async (id: string, status: 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE') => (await api.patch(`/admin/turfs/${id}/status`, { status })).data,
  setCourtStatus: async (id: string, status: 'ACTIVE' | 'INACTIVE') => (await api.patch(`/admin/courts/${id}/status`, { status })).data,
  recheckRefund: async (id: string) => (await api.post(`/admin/refunds/${id}/recheck`)).data,
  settleRefund: async (id: string, note: string) => (await api.post(`/admin/refunds/${id}/settle`, { note })).data,
  updateSettings: async (values: Record<string, number | null>): Promise<PlatformSetting[]> => (await api.patch('/admin/settings', { values })).data,

  // Offers (platform offers are paid by the platform; venue offers by their owner)
  offers: async (params: Params): Promise<PageResult<Offer> & { counts: Partial<Record<'PLATFORM' | 'OWNER', number>> }> => (await api.get('/admin/offers', { params })).data,
  createOffer: async (input: OfferInput): Promise<Offer> => (await api.post('/admin/offers', input)).data,
  updateOffer: async (id: string, input: OfferInput): Promise<Offer> => (await api.put(`/admin/offers/${id}`, input)).data,
  setOfferStatus: async (id: string, action: 'pause' | 'resume' | 'end'): Promise<Offer> => (await api.post(`/admin/offers/${id}/status`, { action })).data,
  offerRules: async (): Promise<OwnerOfferRule[]> => (await api.get('/admin/offer-rules')).data,
  saveOfferRules: async (rules: OwnerOfferRule[]): Promise<OwnerOfferRule[]> => (await api.put('/admin/offer-rules', { rules })).data,
  refundPolicy: async (): Promise<RefundPolicy> => (await api.get('/admin/refund-policy')).data,
  saveRefundPolicy: async (steps: RefundPolicy['steps']): Promise<RefundPolicy> => (await api.put('/admin/refund-policy', { steps })).data,
};
