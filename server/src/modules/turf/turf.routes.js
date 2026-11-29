import express from 'express';
import * as turfController from './turf.controller.js';
import { protect, authorizeOwnerOrAdmin } from '../../core/middlewares/auth.middleware.js';
import { validateRequest } from '../../core/middlewares/validation.middleware.js';
import {
  createTurfSchema,
  addSlotSchema,
  updateTurfSchema,
  createCourtSchema,
  updateCourtSchema,
  bulkSlotSchema,
  updateSlotStatusSchema,
  holidaySchema,
  bulkBlockSchema,
  createCourtSetSchema,
  updateCourtSetSchema,
  addCourtsToSetSchema,
  courtSetParamsSchema,
  courtSetBulkSlotSchema,
  courtSetHolidaySchema,
  courtSetBulkBlockSchema,
  availabilitySchema,
  turfListQuerySchema,
} from './turf.validation.js';
import { persistUploadedImages, uploadImages } from '../../core/middlewares/upload.middleware.js';

const router = express.Router();

router.get('/', validateRequest(turfListQuerySchema), turfController.getTurfs);
router.get('/my-turfs', protect, authorizeOwnerOrAdmin, turfController.getMyTurfs);
router.get('/:id', turfController.getTurfById);
// One day's slot statuses, polled by the booking screen while it is open.
router.get('/:id/availability', validateRequest(availabilitySchema), turfController.getTurfAvailability);

router.post(
  '/',
  protect,
  authorizeOwnerOrAdmin,
  uploadImages.array('images', 10),
  validateRequest(createTurfSchema),
  persistUploadedImages,
  turfController.createTurf
);

router.put(
  '/:id',
  protect,
  authorizeOwnerOrAdmin,
  uploadImages.array('images', 10),
  validateRequest(updateTurfSchema),
  persistUploadedImages,
  turfController.updateTurf
);

// Court Management
router.post(
  '/:id/courts',
  protect,
  authorizeOwnerOrAdmin,
  uploadImages.array('images', 5),
  validateRequest(createCourtSchema),
  persistUploadedImages,
  turfController.addCourt
);

router.put(
  '/courts/:courtId',
  protect,
  authorizeOwnerOrAdmin,
  uploadImages.array('images', 5),
  validateRequest(updateCourtSchema),
  persistUploadedImages,
  turfController.updateCourt
);

router.delete(
  '/courts/:courtId',
  protect,
  authorizeOwnerOrAdmin,
  turfController.deleteCourt
);

// Slot Management (Owner only) - Now operates on courtId
router.post(
  '/courts/:id/slots',
  protect,
  authorizeOwnerOrAdmin,
  validateRequest(addSlotSchema),
  turfController.addSlotToTurf
);

router.post(
  '/courts/:id/slots/bulk',
  protect,
  authorizeOwnerOrAdmin,
  validateRequest(bulkSlotSchema),
  turfController.bulkAddSlots
);

router.patch(
  '/slots/:slotId',
  protect,
  authorizeOwnerOrAdmin,
  validateRequest(updateSlotStatusSchema),
  turfController.toggleSlotStatus
);

router.post(
  '/courts/:id/holiday',
  protect,
  authorizeOwnerOrAdmin,
  validateRequest(holidaySchema),
  turfController.setHoliday
);

router.post(
  '/courts/:id/slots/bulk-block',
  protect,
  authorizeOwnerOrAdmin,
  validateRequest(bulkBlockSchema),
  turfController.bulkBlock
);

// Court sets (Owner only): many identical tennis / pickleball / badminton courts managed together.
const ownerOnly = [protect, authorizeOwnerOrAdmin];
router.post('/:id/court-sets', ...ownerOnly, validateRequest(createCourtSetSchema), turfController.createCourtSet);
router.put('/court-sets/:setId', ...ownerOnly, validateRequest(updateCourtSetSchema), turfController.updateCourtSet);
router.delete('/court-sets/:setId', ...ownerOnly, validateRequest(courtSetParamsSchema), turfController.deleteCourtSet);
router.post('/court-sets/:setId/courts', ...ownerOnly, validateRequest(addCourtsToSetSchema), turfController.addCourtsToSet);
router.post('/court-sets/:setId/slots/bulk', ...ownerOnly, validateRequest(courtSetBulkSlotSchema), turfController.generateCourtSetSlots);
router.post('/court-sets/:setId/holiday', ...ownerOnly, validateRequest(courtSetHolidaySchema), turfController.setCourtSetHoliday);
router.post('/court-sets/:setId/slots/bulk-block', ...ownerOnly, validateRequest(courtSetBulkBlockSchema), turfController.blockCourtSetTimeRange);

export default router;
