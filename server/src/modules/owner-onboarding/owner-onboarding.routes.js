import express from 'express';
import { validateRequest } from '../../core/middlewares/validation.middleware.js';
import * as controller from './owner-onboarding.controller.js';
import { completeOwnerRegistrationSchema, ownerApplicationSchema, ownerApplicationStatusSchema, ownerInviteDetailsSchema } from './owner-onboarding.validation.js';
import { ownerApplicationRateLimit } from '../../core/middlewares/auth-rate-limit.middleware.js';

const router = express.Router();
router.post('/applications', ownerApplicationRateLimit, validateRequest(ownerApplicationSchema), controller.submitApplication);
// The applicant's device checks where its application stands ("In review", "You're in", "Not this time").
router.get('/applications/:id', validateRequest(ownerApplicationStatusSchema), controller.getApplicationStatus);
router.get('/invitations/:token', validateRequest(ownerInviteDetailsSchema), controller.getInvitationDetails);
router.post('/invitations/complete', validateRequest(completeOwnerRegistrationSchema), controller.completeRegistration);

export default router;
