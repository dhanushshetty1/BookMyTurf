import express from 'express';
import { protect, authorizeAdmin, authorizeSuperAdmin } from '../../core/middlewares/auth.middleware.js';
import * as adminService from './admin.service.js';
import { withAdminLog } from './admin-activity.js';
import { isValidPhone, normalizePhone } from '../../core/utils/phone.js';
import * as ownerOnboardingService from '../owner-onboarding/owner-onboarding.service.js';
import * as offerService from '../offer/offer.service.js';
import { validateRequest } from '../../core/middlewares/validation.middleware.js';
import { createOfferSchema, offerStatusSchema, updateOfferSchema } from '../offer/offer.validation.js';
import { assistantOverview } from '../chat/chat.stats.js';

// Admin dashboard API. Staff admins (ADMIN) can read everything and cancel bookings;
// every other change is for the super admin only, and each change is written to the activity log.
const router = express.Router();
router.use(protect, authorizeAdmin);

const listQuery = (query) => ({
  search: String(query.search || ''),
  role: String(query.role || ''),
  status: String(query.status || ''),
  page: Number(query.page) || 1,
  pageSize: Number(query.pageSize) || 25,
});

/** Wrap a handler: send its result as JSON and pass errors (with their HTTP status) on. */
const handle = (fn, status = 200) => async (req, res, next) => {
  try { res.status(status).json(await fn(req)); }
  catch (error) { if (error.status) res.status(error.status); next(error); }
};

/** Name, email, password (8–64 characters) and an optional 10-digit phone; or an error message. */
const newAccountInput = (body) => {
  const { name, email, password, phone } = body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())
    || typeof password !== 'string' || password.length < 8 || password.length > 64 || Buffer.byteLength(password, 'utf8') > 72) {
    return { error: 'Provide a name, valid email, optional phone, and password of 8 to 64 characters.' };
  }
  const hasPhone = phone !== undefined && phone !== null && phone !== '';
  if (hasPhone && !isValidPhone(phone)) return { error: 'Phone number must be exactly 10 digits.' };
  return { value: { name: name.trim(), email: email.trim().toLowerCase(), password, phone: hasPhone ? normalizePhone(phone) : undefined } };
};

const createAccount = (create) => async (req, res, next) => {
  const input = newAccountInput(req.body);
  if (input.error) return res.status(400).json({ message: input.error });
  return handle((r) => create(r.user.id, input.value), 201)(req, res, next);
};

// Reading
router.get('/overview', handle(() => adminService.getOverview()));
router.get('/accounts', handle((req) => adminService.listAccounts(listQuery(req.query))));
router.get('/accounts/:id', handle((req) => adminService.getAccount(req.params.id)));
router.get('/turfs', handle((req) => adminService.listTurfs(listQuery(req.query))));
router.get('/turfs/:id', handle((req) => adminService.getTurf(req.params.id)));
router.get('/bookings', handle((req) => adminService.listBookings(listQuery(req.query))));
router.get('/payments', handle((req) => adminService.listPayments(listQuery(req.query))));
router.get('/settings', handle(() => adminService.getSettings()));
router.get('/offers', handle((req) => offerService.adminListOffers(listQuery(req.query))));
router.get('/offer-rules', handle(() => offerService.getOwnerRulesView()));
router.get('/refund-policy', handle(() => offerService.getRefundPolicyView()));
router.get('/activity', authorizeSuperAdmin, handle((req) => adminService.listActivity(listQuery(req.query))));
router.get('/assistant', authorizeSuperAdmin, handle(() => assistantOverview()));
router.get('/owner-applications', authorizeSuperAdmin, handle((req) => ownerOnboardingService.listOwnerApplications(listQuery(req.query))));

// Bookings (staff admins too)
router.post('/bookings/:id/cancel', handle((req) => adminService.cancelBooking(req.user.id, req.params.id)));

// Venues and courts
router.patch('/turfs/:id/status', authorizeSuperAdmin, handle((req) => adminService.setTurfStatus(req.user.id, req.params.id, req.body?.status)));
router.patch('/courts/:id/status', authorizeSuperAdmin, handle((req) => adminService.setCourtStatus(req.user.id, req.params.id, req.body?.status)));

// People
router.post('/admins', authorizeSuperAdmin, createAccount(adminService.createAdmin));
router.post('/owners', authorizeSuperAdmin, createAccount(adminService.createOwner));
router.patch('/accounts/:id/status', authorizeSuperAdmin, (req, res, next) => {
  if (typeof req.body?.isActive !== 'boolean') return res.status(400).json({ message: 'isActive must be a boolean.' });
  return handle((r) => adminService.setAccountStatus(r.user.id, r.params.id, r.body.isActive))(req, res, next);
});
router.patch('/accounts/:id/role', authorizeSuperAdmin, handle((req) => adminService.changeRole(req.user.id, req.params.id, req.body?.role)));
router.post('/accounts/:id/reset-password', authorizeSuperAdmin, handle((req) => adminService.resetPassword(req.user.id, req.params.id)));
router.post('/accounts/:id/send-reset-code', authorizeSuperAdmin, handle((req) => adminService.sendResetCode(req.user.id, req.params.id)));
router.post('/accounts/:id/sign-out', authorizeSuperAdmin, handle((req) => adminService.signOutEverywhere(req.user.id, req.params.id)));
router.delete('/accounts/:id', authorizeSuperAdmin, handle((req) => adminService.deleteAccount(req.user.id, req.params.id)));

// Refunds
router.post('/refunds/:id/recheck', authorizeSuperAdmin, handle((req) => adminService.recheckRefund(req.user.id, req.params.id)));
router.post('/refunds/:id/settle', authorizeSuperAdmin, handle((req) => adminService.settleRefund(req.user.id, req.params.id, req.body?.note)));

// Platform rules
router.patch('/settings', authorizeSuperAdmin, handle((req) => adminService.updateSettings(req.user.id, req.body?.values)));

// Offers, what owners may offer, and refund steps
router.post('/offers', authorizeSuperAdmin, validateRequest(createOfferSchema), handle((req) => offerService.createPlatformOffer(req.user.id, req.body), 201));
router.put('/offers/:id', authorizeSuperAdmin, validateRequest(updateOfferSchema), handle((req) => offerService.updatePlatformOffer(req.user.id, req.params.id, req.body)));
router.post('/offers/:id/status', authorizeSuperAdmin, validateRequest(offerStatusSchema), handle((req) => offerService.setOfferStatusByAdmin(req.user.id, req.params.id, req.body.action)));
router.put('/offer-rules', authorizeSuperAdmin, handle((req) => offerService.saveOwnerRules(req.user.id, req.body?.rules)));
router.put('/refund-policy', authorizeSuperAdmin, handle((req) => offerService.saveRefundPolicy(req.user.id, req.body?.steps)));

// Owner requests
router.post('/owner-applications/:id/invite', authorizeSuperAdmin, handle((req) => withAdminLog(req.user.id, (result) => ({
  action: 'OWNER_REQUEST_APPROVED', targetType: 'OWNER_REQUEST', targetId: req.params.id,
  summary: result?.activatedDirectly ? `Owner request approved; ${result.email} can sign in now` : 'Owner request approved; registration link sent',
}), () => ownerOnboardingService.issueOwnerInvitation(req.params.id))));
router.post('/owner-applications/:id/reject', authorizeSuperAdmin, handle((req) => {
  const reviewNote = typeof req.body?.reviewNote === 'string' ? req.body.reviewNote.slice(0, 1000) : null;
  return withAdminLog(req.user.id, {
    action: 'OWNER_REQUEST_REJECTED', targetType: 'OWNER_REQUEST', targetId: req.params.id,
    summary: 'Owner request rejected', ...(reviewNote ? { details: { note: reviewNote } } : {}),
  }, () => ownerOnboardingService.rejectOwnerApplication(req.params.id, reviewNote));
}));

export default router;
