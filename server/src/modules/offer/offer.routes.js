import express from 'express';
import { optionalAuth, protect } from '../../core/middlewares/auth.middleware.js';
import { validateRequest } from '../../core/middlewares/validation.middleware.js';
import * as offerService from './offer.service.js';
import {
  createOfferSchema, offerStatusSchema, quoteSchema, updateOfferSchema, venueOffersSchema,
} from './offer.validation.js';

const router = express.Router();

/** Send a handler's result as JSON; errors (with their HTTP status) go to the error handler. */
export const handle = (fn, status = 200) => async (req, res, next) => {
  try { res.status(status).json(await fn(req)); } catch (error) { next(error); }
};

/** Venue offers are managed by venue owners (the super admin uses the admin dashboard). */
const ownerOnly = (req, res, next) => (req.user?.role === 'OWNER'
  ? next()
  : res.status(403).json({ message: 'Only venue owners can manage venue offers.' }));

// Players
router.get('/venue/:turfId', validateRequest(venueOffersSchema), handle((req) => offerService.listVenueOffers(req.params.turfId)));
router.get('/platform', optionalAuth, handle((req) => offerService.listPlatformOffers(req.user?.id || null)));
// The player's loyalty rewards and progress ("On us" when one unlocks).
router.get('/rewards', protect, handle((req) => offerService.listMyRewards(req.user.id)));
router.post('/quote', protect, validateRequest(quoteSchema), handle((req) => offerService.quote(req.user.id, req.body)));

// Owners
router.get('/owner', protect, ownerOnly, handle((req) => offerService.listOwnerOffers(req.user.id)));
router.post('/owner', protect, ownerOnly, validateRequest(createOfferSchema), handle((req) => offerService.createOwnerOffer(req.user.id, req.body), 201));
router.put('/owner/:id', protect, ownerOnly, validateRequest(updateOfferSchema), handle((req) => offerService.updateOwnerOffer(req.user.id, req.params.id, req.body)));
router.post('/owner/:id/status', protect, ownerOnly, validateRequest(offerStatusSchema), handle((req) => offerService.setOwnerOfferStatus(req.user.id, req.params.id, req.body.action)));

export default router;
