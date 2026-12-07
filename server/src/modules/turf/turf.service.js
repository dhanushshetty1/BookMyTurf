import * as turfRepo from './turf.repo.js';
import prisma from '../../core/config/db.js';
import { randomUUID } from 'node:crypto';
import { capacityResourceKey, ensureCapacityWindow, ensureCapacityWindows, lockCapacityWindow, recalculateCapacitySlotStatuses, sumActiveUnits, withCapacityTransaction } from '../booking/capacity-window.repo.js';
import { httpError } from '../../core/utils/http-error.js';
import { compareCourtNames, nextCourtNames } from './court-set.utils.js';
import { MAX_COURTS_PER_SET } from './turf.validation.js';
import { markHappyHourSlots, venueOfferHeadlines } from '../offer/offer.service.js';

const COURT_UPDATE_FIELDS = new Set([
  'name', 'type', 'pricePerHour', 'weekendPricePerHour', 'allowHalfCourtBooking',
  'halfCourtPricePerHour', 'halfCourtWeekendPricePerHour', 'images', 'status'
]);

/** What can differ between the courts of one set. */
const COURT_IN_SET_FIELDS = new Set(['name', 'status', 'images']);

const IST_OFFSET_MINUTES = 330;

const parseIsoDateParts = (dateStr) => {
  const [year, month, day] = dateStr.split('-').map(Number);
  return { year, month, day };
};

const addDaysToIsoDate = (dateStr, days) => {
  const { year, month, day } = parseIsoDateParts(dateStr);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
};

const getDayOfWeekForIsoDate = (dateStr) => {
  const { year, month, day } = parseIsoDateParts(dateStr);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
};

const localIstDateTimeToUtc = (dateStr, totalMinutes) => {
  const { year, month, day } = parseIsoDateParts(dateStr);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return new Date(Date.UTC(year, month - 1, day, hours, minutes) - IST_OFFSET_MINUTES * 60 * 1000);
};

const localIstDateRangeToUtc = (dateStr) => ({
  start: localIstDateTimeToUtc(dateStr, 0),
  end: localIstDateTimeToUtc(addDaysToIsoDate(dateStr, 1), 0)
});

const parseTimeToMinutes = (timeStr) => {
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
};

const normalizeSharedCourtName = (name, sport) => {
  const cleanedName = String(name || '').trim();
  const sportLabel = sport.charAt(0) + sport.slice(1).toLowerCase();
  const withoutSport = cleanedName.replace(/\s*(cricket|football)\s*$/i, '').trim();
  return `${withoutSport || cleanedName} ${sportLabel}`.trim();
};

const getLinkedCourts = async (court) => {
  if (!court?.sharedCourtGroupId) return [court];

  return await prisma.court.findMany({
    where: {
      sharedCourtGroupId: court.sharedCourtGroupId,
      turfId: court.turfId
    }
  });
};

/**
 * Locks the capacity windows of the courts' slots that haven't ended (ended ones can't be
 * booked any more, and a court's whole history would mean thousands of locks).
 */
const lockCourtCapacityWindows = async (tx, courtIds, now = new Date()) => {
  if (!courtIds.length) return;
  const references = await tx.slot.findMany({
    where: { courtId: { in: courtIds }, endTimeUTC: { gt: now } },
    select: { capacityWindowId: true }
  });
  const windowIds = [...new Set(references.map(({ capacityWindowId }) => capacityWindowId))].sort();
  for (const capacityWindowId of windowIds) await lockCapacityWindow(tx, capacityWindowId);
};

/**
 * Gives a newly linked court (football on a cricket ground) the source court's slots that
 * haven't ended, each sharing a capacity window with its original. Ended slots stay as they
 * are: they can't be booked, and copying a court's history made this one long transaction.
 */
const copySlotsToLinkedCourt = async (tx, sourceCourtId, targetCourtId, sharedCourt, now = new Date()) => {
  const sourceSlots = await tx.slot.findMany({
    where: { courtId: sourceCourtId, endTimeUTC: { gt: now } },
    orderBy: { startTimeUTC: 'asc' }
  });

  if (sourceSlots.length === 0) return;

  const copies = [];
  for (const slot of sourceSlots) {
    const capacityWindow = await ensureCapacityWindow(tx, sharedCourt, slot.startTimeUTC, slot.endTimeUTC);
    await tx.slot.update({
      where: { id: slot.id },
      data: { capacityWindowId: capacityWindow.id }
    });
    copies.push({
      courtId: targetCourtId,
      capacityWindowId: capacityWindow.id,
      startTimeUTC: slot.startTimeUTC,
      endTimeUTC: slot.endTimeUTC,
      status: slot.status,
      price: slot.price,
      blockReason: slot.blockReason
    });
  }
  await tx.slot.createMany({ data: copies, skipDuplicates: true });
};

/**
 * Listed venues. Without `limit`, the first MAX_LIST_TURFS by name (what the apps use today);
 * with it, one page and the total for paging.
 */
export const getAllTurfs = async ({ search, sport, limit, offset = 0 } = {}) => {
  const turfs = await turfRepo.findAllTurfs({ search, sport, limit: limit ?? turfRepo.MAX_LIST_TURFS, offset });
  const [total, headlines] = await Promise.all([
    limit !== undefined ? turfRepo.countListedTurfs({ search, sport }) : null,
    venueOfferHeadlines(turfs.map((turf) => turf.id)),
  ]);
  // Short lines about the venue's offers, for the venue cards.
  for (const turf of turfs) turf.offers = headlines.get(turf.id) || [];
  return { turfs, total };
};

export const getTurfDetails = async (id) => {
  const turf = await turfRepo.findPublicTurfById(id);
  if (!turf) {
    const error = new Error('Turf not found');
    error.status = 404;
    throw error;
  }
  await markHappyHourSlots(turf.id, turf.courts);
  return turf;
};

export const getTurfDayAvailability = async (id, date) => {
  const availability = await turfRepo.findTurfDayAvailability(id, date);
  if (!availability) throw httpError(404, 'Turf not found');
  await markHappyHourSlots(id, availability.courts);
  return availability;
};

export const addTurf = async (turfData) => {
  return await withCapacityTransaction(async (tx) => {
    const owner = await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${turfData.ownerId} FOR UPDATE`;
    if (!owner.length) {
      const error = new Error('Owner account not found');
      error.status = 404;
      throw error;
    }
    const existingTurfCount = await tx.turf.count({ where: { ownerId: turfData.ownerId } });
    if (existingTurfCount > 0) {
      const error = new Error('You can only have one turf facility.');
      error.status = 400;
      throw error;
    }
    return await tx.turf.create({ data: turfData });
  });
};

export const getOwnerTurfs = async (ownerId) => {
  return await turfRepo.findTurfsByOwner(ownerId);
};

export const updateOwnedTurf = async (id, ownerId, turfData) => {
  return await withCapacityTransaction(async (tx) => {
    const turf = await tx.turf.findUnique({ where: { id }, select: { ownerId: true } });
    if (!turf) {
      const error = new Error('Turf not found');
      error.status = 404;
      throw error;
    }
    if (turf.ownerId !== ownerId) {
      const error = new Error('Unauthorized');
      error.status = 403;
      throw error;
    }
    if (turfData.status !== undefined) {
      const courts = await tx.court.findMany({ where: { turfId: id }, select: { id: true } });
      await lockCourtCapacityWindows(tx, courts.map(({ id: courtId }) => courtId));
    }
    return await tx.turf.update({ where: { id }, data: turfData });
  });
};

// Court Management
export const addCourt = async (turfId, courtData, ownerId) => {
  const turf = await turfRepo.findTurfById(turfId);
  if (!turf || turf.ownerId !== ownerId) {
    const error = new Error('Unauthorized or Turf not found');
    error.status = 403;
    throw error;
  }

  if (courtData.type === 'CRICKET_FOOTBALL') {
    const sharedCourtGroupId = randomUUID();
    const { type, name, ...baseCourtData } = courtData;

    return await withCapacityTransaction(async (tx) => {
      const cricketCourt = await tx.court.create({
        data: {
          ...baseCourtData,
          turfId,
          sharedCourtGroupId,
          type: 'CRICKET',
          name: normalizeSharedCourtName(name, 'CRICKET')
        }
      });

      // The football side starts with the ground's own settings (price, half court, photos,
      // status); whatever this request changes applies to both.
      const inherited = Object.fromEntries([...COURT_UPDATE_FIELDS]
        .filter((field) => field !== 'name' && field !== 'type' && court[field] !== undefined)
        .map((field) => [field, court[field]]));
      const footballCourt = await tx.court.create({
        data: {
          ...inherited,
          ...baseCourtData,
          turfId,
          sharedCourtGroupId,
          type: 'FOOTBALL',
          name: normalizeSharedCourtName(name, 'FOOTBALL')
        }
      });

      return [cricketCourt, footballCourt];
    });
  }

  return await turfRepo.createCourt({
    ...courtData,
    turfId
  });
};

export const updateCourt = async (courtId, courtData, ownerId) => {
  const updateData = Object.fromEntries(Object.entries(courtData).filter(([field]) => COURT_UPDATE_FIELDS.has(field)));

  const court = await turfRepo.findCourtById(courtId);
  if (!court || court.turf.ownerId !== ownerId) {
    const error = new Error('Unauthorized or Court not found');
    error.status = 403;
    throw error;
  }

  // Courts in a set share sport and pricing; those are edited on the set so every court stays alike.
  if (court.courtSetId) {
    const setOwned = Object.keys(updateData).filter((field) => !COURT_IN_SET_FIELDS.has(field));
    if (setOwned.length) throw httpError(400, 'This court belongs to a court set. Change its sport and pricing on the court set.');
  }

  if (updateData.type === 'CRICKET_FOOTBALL' && !court.sharedCourtGroupId) {
    const sharedCourtGroupId = randomUUID();
    const { type, name, ...baseCourtData } = updateData;

    return await withCapacityTransaction(async (tx) => {
      await lockCourtCapacityWindows(tx, [courtId]);
      const cricketCourt = await tx.court.update({
        where: { id: courtId },
        data: {
          ...baseCourtData,
          sharedCourtGroupId,
          type: 'CRICKET',
          name: normalizeSharedCourtName(name || court.name, 'CRICKET')
        }
      });

      // The football side starts with the ground's own settings (price, half court, photos,
      // status); whatever this request changes applies to both.
      const inherited = Object.fromEntries([...COURT_UPDATE_FIELDS]
        .filter((field) => field !== 'name' && field !== 'type' && court[field] !== undefined)
        .map((field) => [field, court[field]]));
      const footballCourt = await tx.court.create({
        data: {
          ...inherited,
          ...baseCourtData,
          turfId: court.turfId,
          sharedCourtGroupId,
          type: 'FOOTBALL',
          name: normalizeSharedCourtName(name || court.name, 'FOOTBALL')
        }
      });

      await copySlotsToLinkedCourt(tx, cricketCourt.id, footballCourt.id, cricketCourt);

      return cricketCourt;
    });
  }

  if (court.sharedCourtGroupId) {
    if (updateData.type === 'CRICKET_FOOTBALL') {
      delete updateData.type;
    }

    const sharedUpdateData = {
      pricePerHour: updateData.pricePerHour,
      weekendPricePerHour: updateData.weekendPricePerHour,
      allowHalfCourtBooking: updateData.allowHalfCourtBooking,
      halfCourtPricePerHour: updateData.halfCourtPricePerHour,
      halfCourtWeekendPricePerHour: updateData.halfCourtWeekendPricePerHour,
      images: updateData.images,
      status: updateData.status
    };

    Object.keys(sharedUpdateData).forEach((key) => {
      if (sharedUpdateData[key] === undefined) delete sharedUpdateData[key];
    });

    return await withCapacityTransaction(async (tx) => {
      if (updateData.status !== undefined) {
        const linkedCourts = await tx.court.findMany({
          where: { sharedCourtGroupId: court.sharedCourtGroupId, turfId: court.turfId },
          select: { id: true }
        });
        await lockCourtCapacityWindows(tx, linkedCourts.map(({ id: linkedCourtId }) => linkedCourtId));
      }
      const updatedCourt = await tx.court.update({
        where: { id: courtId },
        data: updateData
      });

      if (Object.keys(sharedUpdateData).length > 0) {
        await tx.court.updateMany({
          where: {
            sharedCourtGroupId: court.sharedCourtGroupId,
            turfId: court.turfId,
            id: { not: courtId }
          },
          data: sharedUpdateData
        });
      }

      return updatedCourt;
    });
  }

  return await withCapacityTransaction(async (tx) => {
    if (updateData.status !== undefined) await lockCourtCapacityWindows(tx, [courtId]);
    return await tx.court.update({ where: { id: courtId }, data: updateData });
  });
};

/**
 * Deletes courts that have never been booked. Locks their capacity windows first so a booking
 * cannot land mid-delete. Runs inside the caller's transaction.
 */
const deleteUnbookedCourts = async (tx, courtIds) => {
  const slots = await tx.slot.findMany({ where: { courtId: { in: courtIds } }, select: { id: true, capacityWindowId: true } });
  const capacityWindowIds = [...new Set(slots.map((slot) => slot.capacityWindowId))].sort();
  for (const capacityWindowId of capacityWindowIds) await lockCapacityWindow(tx, capacityWindowId);
  if (slots.length) {
    const bookingCount = await tx.booking.count({ where: { slotId: { in: slots.map((slot) => slot.id) } } });
    if (bookingCount > 0) {
      const error = new Error('Cannot delete a court with booking history');
      error.status = 409;
      throw error;
    }
  }
  return await tx.court.deleteMany({ where: { id: { in: courtIds } } });
};

export const deleteCourt = async (courtId, ownerId) => {
  const court = await turfRepo.findCourtById(courtId);
  if (!court || court.turf.ownerId !== ownerId) {
    const error = new Error('Unauthorized or Court not found');
    error.status = 403;
    throw error;
  }

  const courtWhere = court.sharedCourtGroupId
    ? { sharedCourtGroupId: court.sharedCourtGroupId, turfId: court.turfId }
    : { id: courtId };
  return await withCapacityTransaction(async (tx) => {
    const courtIds = (await tx.court.findMany({ where: courtWhere, select: { id: true } })).map(({ id }) => id);
    const result = await deleteUnbookedCourts(tx, courtIds);
    // A set with no courts left has nothing to show; remove it with its last court.
    if (court.courtSetId && await tx.court.count({ where: { courtSetId: court.courtSetId } }) === 0) {
      await tx.courtSet.delete({ where: { id: court.courtSetId } });
    }
    return result;
  });
};

// Slot Management
export const addSlot = async (courtId, slotData, ownerId) => {
  const court = await turfRepo.findCourtById(courtId);
  if (!court || court.turf.ownerId !== ownerId) {
    const error = new Error('Unauthorized or Court not found');
    error.status = 403;
    throw error;
  }

  const linkedCourts = await getLinkedCourts(court);
  return await withCapacityTransaction(async (tx) => {
    const startTimeUTC = localIstDateTimeToUtc(slotData.date, parseTimeToMinutes(slotData.startTime));
    const endTimeUTC = localIstDateTimeToUtc(slotData.date, parseTimeToMinutes(slotData.endTime));
    const isWeekend = [0, 6].includes(getDayOfWeekForIsoDate(slotData.date));
    const existingSlots = await tx.slot.findMany({
      where: {
        courtId: { in: linkedCourts.map(({ id }) => id) },
        startTimeUTC
      },
      select: { courtId: true, endTimeUTC: true }
    });
    if (existingSlots.some((existing) => existing.endTimeUTC.getTime() !== endTimeUTC.getTime())) {
      const error = new Error('A linked court already has a different interval for this start time');
      error.status = 409;
      throw error;
    }
    const windows = new Map();
    const slots = [];
    for (const linkedCourt of linkedCourts) {
      const key = capacityResourceKey(linkedCourt);
      let capacityWindow = windows.get(key);
      if (!capacityWindow) {
        capacityWindow = await ensureCapacityWindow(tx, linkedCourt, startTimeUTC, endTimeUTC);
        windows.set(key, capacityWindow);
      }
      slots.push({
        courtId: linkedCourt.id,
        capacityWindowId: capacityWindow.id,
        startTimeUTC,
        endTimeUTC,
        status: 'AVAILABLE',
        price: slotData.price ?? (isWeekend
          ? (linkedCourt.weekendPricePerHour || linkedCourt.pricePerHour)
          : linkedCourt.pricePerHour)
      });
    }
    return await tx.slot.createMany({ data: slots, skipDuplicates: true });
  });
};

/** The slot rows a bulk request describes, for each of `courts` (no database access). */
const buildBulkSlots = (courts, bulkData) => {
  const { startDate, endDate, daysOfWeek, startTime, endTime, durationMinutes, standardPrice, peakPrice, peakHourStart } = bulkData;
  const slots = [];
  let currentDate = startDate;

  while (currentDate <= endDate) {
    const dayOfWeek = getDayOfWeekForIsoDate(currentDate);
    if (daysOfWeek.includes(dayOfWeek)) {
      const startMinutes = parseTimeToMinutes(startTime);
      const endMinutes = parseTimeToMinutes(endTime);
      let currentSlotStartMinutes = startMinutes;

      while (currentSlotStartMinutes + durationMinutes <= endMinutes) {
        const currentSlotEndMinutes = currentSlotStartMinutes + durationMinutes;
        const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
        if (slots.length + courts.length > 5000) {
          const error = new Error('This request would generate too many slots; split it into smaller date ranges');
          error.status = 400;
          throw error;
        }
        courts.forEach((targetCourt) => {
          const courtRate = isWeekend && targetCourt.weekendPricePerHour
            ? targetCourt.weekendPricePerHour
            : targetCourt.pricePerHour;
          const linkedPrice = standardPrice ?? courtRate;
          const isPeakSlot = peakPrice != null && peakHourStart
            && currentSlotStartMinutes >= parseTimeToMinutes(peakHourStart);
          slots.push({
            courtId: targetCourt.id,
            startTimeUTC: localIstDateTimeToUtc(currentDate, currentSlotStartMinutes),
            endTimeUTC: localIstDateTimeToUtc(currentDate, currentSlotEndMinutes),
            price: isPeakSlot ? peakPrice : linkedPrice,
            status: 'AVAILABLE'
          });
        });

        currentSlotStartMinutes = currentSlotEndMinutes;
      }
    }

    currentDate = addDaysToIsoDate(currentDate, 1);
  }
  return slots;
};

/** Saves slot rows, giving each its capacity window. Existing slots (same court and start) are skipped. */
const insertSlots = (courts, slots) => withCapacityTransaction(async (tx) => {
  const courtsById = new Map(courts.map((court) => [court.id, court]));
  const entries = slots.map((slot) => ({
    court: courtsById.get(slot.courtId),
    startTimeUTC: slot.startTimeUTC,
    endTimeUTC: slot.endTimeUTC
  }));
  const windows = await ensureCapacityWindows(tx, entries);
  const slotRows = slots.map((slot, index) => ({
    ...slot,
    capacityWindowId: windows.get(`${capacityResourceKey(entries[index].court)}:${slot.startTimeUTC.toISOString()}`).id
  }));
  return await tx.slot.createMany({ data: slotRows, skipDuplicates: true });
}, 3, { timeout: 30000 });

export const generateBulkSlots = async (courtId, bulkData, ownerId) => {
  const court = await turfRepo.findCourtById(courtId);
  if (!court || court.turf.ownerId !== ownerId) {
    const error = new Error('Unauthorized or Court not found');
    error.status = 403;
    throw error;
  }

  const linkedCourts = await getLinkedCourts(court);
  return await insertSlots(linkedCourts, buildBulkSlots(linkedCourts, bulkData));
};

export const updateSlotStatus = async (slotId, status, ownerId) => {
  const slot = await prisma.slot.findUnique({
    where: { id: slotId },
    include: { court: { include: { turf: true } } }
  });

  if (!slot || slot.court.turf.ownerId !== ownerId) {
    const error = new Error('Unauthorized');
    error.status = 403;
    throw error;
  }

  return await withCapacityTransaction(async (tx) => {
    const { slots } = await lockCapacityWindow(tx, slot.capacityWindowId);
    if (!slots.some((candidate) => candidate.id === slotId)) throw httpError(404, 'Slot not found');
    const activeUnits = await sumActiveUnits(tx, slot.capacityWindowId);
    if (status === 'BLOCKED' && activeUnits > 0) {
      const error = new Error('Cannot block a slot with an active booking');
      error.status = 409;
      throw error;
    }

    if (status === 'BLOCKED') {
      await tx.slot.updateMany({ where: { capacityWindowId: slot.capacityWindowId }, data: { status } });
    } else {
      // Lift the block first: the recalculation below leaves BLOCKED slots alone, so on its own
      // it never reopened them.
      await tx.slot.updateMany({
        where: { capacityWindowId: slot.capacityWindowId, status: 'BLOCKED' },
        data: { status: 'AVAILABLE', blockReason: null }
      });
      await recalculateCapacitySlotStatuses(tx, slot.capacityWindowId);
    }
    return await tx.slot.findUnique({ where: { id: slotId } });
  });
};

const blockSlotsTransaction = async (where, reason) => withCapacityTransaction(async (tx) => {
  const candidateSlots = await tx.slot.findMany({ where, select: { id: true, capacityWindowId: true } });
  const windowIds = [...new Set(candidateSlots.map((slot) => slot.capacityWindowId))].sort();
  for (const capacityWindowId of windowIds) {
    await lockCapacityWindow(tx, capacityWindowId);
    if (await sumActiveUnits(tx, capacityWindowId) > 0) {
      const error = new Error('Cannot block a slot with an active booking');
      error.status = 409;
      throw error;
    }
  }
  if (windowIds.length === 0) return { count: 0 };
  return await tx.slot.updateMany({
    where: { capacityWindowId: { in: windowIds } },
    data: { status: 'BLOCKED', blockReason: reason }
  });
});

/** Blocks every slot on an IST calendar day for these courts. */
const blockDayForCourts = (courtIds, date, reason) => {
  const dateRange = localIstDateRangeToUtc(date);
  return blockSlotsTransaction({
    courtId: { in: courtIds },
    startTimeUTC: { gte: dateRange.start, lt: dateRange.end }
  }, reason);
};

/** Blocks the slots starting in a time range of an IST day for these courts. */
const blockRangeForCourts = (courtIds, rangeData) => blockSlotsTransaction({
  courtId: { in: courtIds },
  startTimeUTC: {
    gte: localIstDateTimeToUtc(rangeData.date, parseTimeToMinutes(rangeData.startTime)),
    lt: localIstDateTimeToUtc(rangeData.date, parseTimeToMinutes(rangeData.endTime))
  }
}, rangeData.reason || 'Manual Block');

export const blockDate = async (courtId, date, reason, ownerId) => {
  const court = await turfRepo.findCourtById(courtId);
  if (!court || court.turf.ownerId !== ownerId) {
    const error = new Error('Unauthorized');
    error.status = 403;
    throw error;
  }

  const linkedCourtIds = (await getLinkedCourts(court)).map((linkedCourt) => linkedCourt.id);
  return await blockDayForCourts(linkedCourtIds, date, reason);
};

export const blockTimeRange = async (courtId, rangeData, ownerId) => {
  const court = await turfRepo.findCourtById(courtId);
  if (!court || court.turf.ownerId !== ownerId) {
    const error = new Error('Unauthorized');
    error.status = 403;
    throw error;
  }

  const linkedCourtIds = (await getLinkedCourts(court)).map((linkedCourt) => linkedCourt.id);
  return await blockRangeForCourts(linkedCourtIds, rangeData);
};

/* ---------- Court sets: many identical courts created, priced and scheduled together ---------- */

// turfId and sharedCourtGroupId are needed to give generated slots their capacity windows.
const COURT_SET_INCLUDE = {
  courts: { select: { id: true, turfId: true, sharedCourtGroupId: true, name: true, status: true, type: true, pricePerHour: true, weekendPricePerHour: true } },
};

const sortSetCourts = (set) => (set ? { ...set, courts: [...set.courts].sort((a, b) => compareCourtNames(a.name, b.name)) } : set);

/** The owner's court set with its courts (in court order), or a 403 like the court routes. */
const ownedCourtSet = async (setId, ownerId, client = prisma) => {
  const set = await client.courtSet.findUnique({
    where: { id: setId },
    include: { ...COURT_SET_INCLUDE, turf: { select: { ownerId: true } } },
  });
  if (!set || set.turf.ownerId !== ownerId) throw httpError(403, 'Unauthorized or court set not found');
  const { turf: _turf, ...rest } = set;
  return sortSetCourts(rest);
};

/** The courts of the set to act on: all of them, or the chosen ones (each must belong to the set). */
const pickSetCourts = (set, courtIds) => {
  if (!courtIds?.length) return set.courts;
  const byId = new Map(set.courts.map((court) => [court.id, court]));
  const chosen = [...new Set(courtIds)].map((id) => byId.get(id));
  if (chosen.some((court) => !court)) throw httpError(400, 'Some selected courts are not part of this court set');
  return chosen;
};

const setCourtRow = (set, turfId, name) => ({
  turfId,
  courtSetId: set.id,
  name,
  type: set.type,
  pricePerHour: set.pricePerHour,
  weekendPricePerHour: set.weekendPricePerHour,
  allowHalfCourtBooking: false,
  images: [],
});

export const createCourtSet = async (turfId, data, ownerId) => {
  const turf = await prisma.turf.findUnique({ where: { id: turfId }, select: { ownerId: true } });
  if (!turf || turf.ownerId !== ownerId) throw httpError(403, 'Unauthorized or Turf not found');
  const { courtCount, courtNamePrefix, ...setData } = data;

  return await withCapacityTransaction(async (tx) => {
    const set = await tx.courtSet.create({ data: { ...setData, turfId } });
    const names = nextCourtNames([], courtCount, courtNamePrefix);
    await tx.court.createMany({ data: names.map((name) => setCourtRow(set, turfId, name)) });
    return await ownedCourtSet(set.id, ownerId, tx);
  });
};

/** Renames or re-prices the set; new prices apply to every court in it. */
export const updateCourtSet = async (setId, data, ownerId) => {
  await ownedCourtSet(setId, ownerId);
  return await withCapacityTransaction(async (tx) => {
    await tx.courtSet.update({ where: { id: setId }, data });
    const pricing = Object.fromEntries(['pricePerHour', 'weekendPricePerHour']
      .filter((field) => data[field] !== undefined)
      .map((field) => [field, data[field]]));
    if (Object.keys(pricing).length) await tx.court.updateMany({ where: { courtSetId: setId }, data: pricing });
    return await ownedCourtSet(setId, ownerId, tx);
  });
};

/** Adds courts numbered after the existing ones ("Court 9", "Court 10"). */
export const addCourtsToSet = async (setId, count, ownerId) => {
  return await withCapacityTransaction(async (tx) => {
    // Lock the set row so two quick "add court" taps cannot pick the same numbers.
    await tx.$queryRaw`SELECT id FROM "CourtSet" WHERE id = ${setId} FOR UPDATE`;
    const set = await ownedCourtSet(setId, ownerId, tx);
    if (set.courts.length + count > MAX_COURTS_PER_SET) {
      throw httpError(400, `A court set can have at most ${MAX_COURTS_PER_SET} courts`);
    }
    const turfId = (await tx.courtSet.findUnique({ where: { id: setId }, select: { turfId: true } })).turfId;
    const names = nextCourtNames(set.courts.map((court) => court.name), count);
    await tx.court.createMany({ data: names.map((name) => setCourtRow(set, turfId, name)) });
    return await ownedCourtSet(setId, ownerId, tx);
  });
};

/** Deletes the set and all its courts; refused when any of them has booking history. */
export const deleteCourtSet = async (setId, ownerId) => {
  const set = await ownedCourtSet(setId, ownerId);
  return await withCapacityTransaction(async (tx) => {
    await deleteUnbookedCourts(tx, set.courts.map((court) => court.id));
    await tx.courtSet.delete({ where: { id: setId } });
    return { deleted: set.courts.length };
  });
};

export const generateCourtSetSlots = async (setId, bulkData, ownerId) => {
  const set = await ownedCourtSet(setId, ownerId);
  const { courtIds, ...rest } = bulkData;
  const courts = pickSetCourts(set, courtIds);
  return await insertSlots(courts, buildBulkSlots(courts, rest));
};

export const blockCourtSetDate = async (setId, { date, courtIds }, ownerId) => {
  const set = await ownedCourtSet(setId, ownerId);
  return await blockDayForCourts(pickSetCourts(set, courtIds).map((court) => court.id), date, 'Holiday');
};

export const blockCourtSetTimeRange = async (setId, { courtIds, ...rangeData }, ownerId) => {
  const set = await ownedCourtSet(setId, ownerId);
  return await blockRangeForCourts(pickSetCourts(set, courtIds).map((court) => court.id), rangeData);
};
