import * as turfService from './turf.service.js';
import { parseArrayField, extractImages } from '../../core/utils/helpers.js';

export const getTurfs = async (req, res, next) => {
  try {
    const { search, sport, limit, offset } = req.query;
    const { turfs, total } = await turfService.getAllTurfs({ search, sport, limit, offset });
    // Still a plain list, so existing apps keep working; paging callers read the total here.
    if (total !== null) res.setHeader('X-Total-Count', String(total));
    res.json(turfs);
  } catch (error) {
    next(error);
  }
};

export const getTurfById = async (req, res, next) => {
  try {
    const turf = await turfService.getTurfDetails(req.params.id);
    res.json(turf);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const getTurfAvailability = async (req, res, next) => {
  try {
    res.json(await turfService.getTurfDayAvailability(req.params.id, req.query.date));
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const getMyTurfs = async (req, res, next) => {
  try {
    const turfs = await turfService.getOwnerTurfs(req.user.id);
    res.json(turfs);
  } catch (error) {
    next(error);
  }
};

export const createTurf = async (req, res, next) => {
  try {
    const facilitiesArray = parseArrayField(req.body.facilities);
    
    const images = extractImages({
      reqFiles: req.files,
      imageUrls: req.body.imageUrls,
      coverIdentifier: req.body.coverIdentifier
    });

    const latitude = req.body.latitude !== undefined ? Number(req.body.latitude) : null;
    const longitude = req.body.longitude !== undefined ? Number(req.body.longitude) : null;

    const turfData = { 
      name: req.body.name,
      location: req.body.location,
      openingTime: req.body.openingTime || null,
      closingTime: req.body.closingTime || null,
      contactNumber: req.body.contactNumber || null,
      address: req.body.address || null,
      facilities: facilitiesArray,
      status: req.body.status || 'ACTIVE',
      googleMapsUrl: req.body.googleMapsUrl || null,
      latitude,
      longitude,
      images,
      ownerId: req.user.id 
    };

    const turf = await turfService.addTurf(turfData);
    res.status(201).json(turf);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const updateTurf = async (req, res, next) => {
  try {
    const turfId = req.params.id;
    const ownerId = req.user.id;
    
    let updateData = { ...req.body };
    
    if (updateData.facilities) {
      updateData.facilities = parseArrayField(updateData.facilities);
    }

    if (updateData.latitude) updateData.latitude = parseFloat(updateData.latitude);
    if (updateData.longitude) updateData.longitude = parseFloat(updateData.longitude);
    
    const hasImageUpdate = (req.files && req.files.length > 0)
      || req.body.existingImages !== undefined
      || req.body.imageUrls !== undefined
      || req.body.coverIdentifier !== undefined;
    if (hasImageUpdate) {
      updateData.images = extractImages({
        reqFiles: req.files,
        existingImages: req.body.existingImages,
        imageUrls: req.body.imageUrls,
        coverIdentifier: req.body.coverIdentifier
      });
    }

    delete updateData.existingImages;
    delete updateData.imageUrls;
    delete updateData.coverIdentifier;

    const turf = await turfService.updateOwnedTurf(turfId, ownerId, updateData);
    res.json(turf);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const addCourt = async (req, res, next) => {
  try {
    const { id: turfId } = req.params;
    
    const images = extractImages({
      reqFiles: req.files,
      existingImages: req.body.existingImages
    });
    
    const courtData = {
      name: req.body.name,
      type: req.body.type,
      pricePerHour: parseFloat(req.body.pricePerHour),
      weekendPricePerHour: req.body.weekendPricePerHour ? parseFloat(req.body.weekendPricePerHour) : null,
      allowHalfCourtBooking: req.body.allowHalfCourtBooking === true || req.body.allowHalfCourtBooking === 'true',
      halfCourtPricePerHour: req.body.halfCourtPricePerHour ? parseFloat(req.body.halfCourtPricePerHour) : null,
      halfCourtWeekendPricePerHour: req.body.halfCourtWeekendPricePerHour ? parseFloat(req.body.halfCourtWeekendPricePerHour) : null,
      images
    };
    if (!courtData.allowHalfCourtBooking) {
      courtData.halfCourtPricePerHour = null;
      courtData.halfCourtWeekendPricePerHour = null;
    }
    const court = await turfService.addCourt(turfId, courtData, req.user.id);
    res.status(201).json(court);
  } catch (error) {
    next(error);
  }
};

export const updateCourt = async (req, res, next) => {
  try {
    const { courtId } = req.params;

    const { existingImages, ...updateData } = req.body;
    if (updateData.allowHalfCourtBooking === false) {
      updateData.halfCourtPricePerHour = null;
      updateData.halfCourtWeekendPricePerHour = null;
    }

    if ((req.files && req.files.length > 0) || existingImages !== undefined) {
      updateData.images = extractImages({ reqFiles: req.files, existingImages });
    }

    const court = await turfService.updateCourt(courtId, updateData, req.user.id);
    res.json(court);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const deleteCourt = async (req, res, next) => {
  try {
    const { courtId } = req.params;
    await turfService.deleteCourt(courtId, req.user.id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
};

export const addSlotToTurf = async (req, res, next) => {
  try {
    const { id: courtId } = req.params;
    const slot = await turfService.addSlot(courtId, req.body, req.user.id);
    res.status(201).json(slot);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const bulkAddSlots = async (req, res, next) => {
  try {
    const { id: courtId } = req.params;
    const result = await turfService.generateBulkSlots(courtId, req.body, req.user.id);
    res.status(201).json(result);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const toggleSlotStatus = async (req, res, next) => {
  try {
    const { slotId } = req.params;
    const slot = await turfService.updateSlotStatus(slotId, req.body.status, req.user.id);
    res.json(slot);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const setHoliday = async (req, res, next) => {
  try {
    const { id: courtId } = req.params;
    const { date } = req.body;
    const result = await turfService.blockDate(courtId, date, 'Holiday', req.user.id);
    res.json(result);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const bulkBlock = async (req, res, next) => {
  try {
    const { id: courtId } = req.params;
    const result = await turfService.blockTimeRange(courtId, req.body, req.user.id);
    res.json(result);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

/* ---------- Court sets ---------- */

/** Wraps a court-set handler: run it, send its result with `status`, pass errors on. */
const courtSetHandler = (status, run) => async (req, res, next) => {
  try {
    const result = await run(req);
    res.status(status).json(result);
  } catch (error) {
    next(error);
  }
};

export const createCourtSet = courtSetHandler(201, (req) => turfService.createCourtSet(req.params.id, req.body, req.user.id));
export const updateCourtSet = courtSetHandler(200, (req) => turfService.updateCourtSet(req.params.setId, req.body, req.user.id));
export const addCourtsToSet = courtSetHandler(201, (req) => turfService.addCourtsToSet(req.params.setId, req.body.count, req.user.id));
export const deleteCourtSet = courtSetHandler(200, (req) => turfService.deleteCourtSet(req.params.setId, req.user.id));
export const generateCourtSetSlots = courtSetHandler(201, (req) => turfService.generateCourtSetSlots(req.params.setId, req.body, req.user.id));
export const setCourtSetHoliday = courtSetHandler(200, (req) => turfService.blockCourtSetDate(req.params.setId, req.body, req.user.id));
export const blockCourtSetTimeRange = courtSetHandler(200, (req) => turfService.blockCourtSetTimeRange(req.params.setId, req.body, req.user.id));
