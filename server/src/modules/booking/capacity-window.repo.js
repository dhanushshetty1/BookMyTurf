import prisma from '../../core/config/db.js';
import { httpError } from '../../core/utils/http-error.js';

const getDatabaseErrorCodes = (error) => {
  const values = [error, error?.cause, error?.meta, error?.meta?.cause];
  return new Set(values.flatMap((value) => [value?.code, value?.sqlState, value?.sqlstate]).filter(Boolean));
};

export const withCapacityTransaction = async (callback, maxAttempts = 3, options) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await prisma.$transaction(callback, options);
    } catch (error) {
      const codes = getDatabaseErrorCodes(error);
      const transient = codes.has('P2034') || codes.has('40P01') || codes.has('40001');
      if (!transient) throw error;
      if (attempt >= maxAttempts) {
        const exhausted = new Error('Booking transaction could not complete due to temporary database contention');
        exhausted.status = 503;
        exhausted.code = 'TRANSIENT_TRANSACTION_FAILURE';
        exhausted.cause = error;
        throw exhausted;
      }
      const baseDelayMs = 20 * (2 ** (attempt - 1));
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs + Math.floor(Math.random() * 40)));
    }
  }
};

const lockSlotsForWindow = async (tx, capacityWindowId) => tx.$queryRaw`
  SELECT * FROM "Slot"
  WHERE "capacityWindowId" = ${capacityWindowId}
  ORDER BY id
  FOR UPDATE
`;

export const lockCapacityWindow = async (tx, capacityWindowId) => {
  const rows = await tx.$queryRaw`
    SELECT * FROM "CapacityWindow" WHERE id = ${capacityWindowId} FOR UPDATE
  `;
  if (!rows.length) throw httpError(404, 'Capacity window not found');
  const slots = await lockSlotsForWindow(tx, capacityWindowId);
  if (slots.some((slot) => slot.startTimeUTC.getTime() !== rows[0].startTimeUTC.getTime()
    || slot.endTimeUTC.getTime() !== rows[0].endTimeUTC.getTime())) {
    const error = new Error('Linked court slots have mismatched time intervals; this capacity window is unavailable');
    error.status = 409;
    throw error;
  }
  return { capacityWindow: rows[0], slots };
};

export const lockCapacityForSlot = async (tx, slotId) => {
  const slot = await tx.slot.findUnique({
    where: { id: slotId },
    include: { court: true }
  });
  if (!slot) throw httpError(404, 'Slot not found');
  const { capacityWindow, slots } = await lockCapacityWindow(tx, slot.capacityWindowId);
  const lockedSlot = slots.find((candidate) => candidate.id === slotId);
  if (!lockedSlot) throw httpError(409, 'Slot is no longer available');
  return { capacityWindow, slots, selectedSlot: lockedSlot, court: slot.court };
};

export const lockCapacityForBooking = async (tx, bookingId) => {
  const reference = await tx.booking.findUnique({
    where: { id: bookingId },
    select: { slotId: true }
  });
  if (!reference) throw httpError(404, 'Booking not found');
  const capacity = await lockCapacityForSlot(tx, reference.slotId);
  const bookingRows = await tx.$queryRaw`
    SELECT * FROM "Booking" WHERE id = ${bookingId} FOR UPDATE
  `;
  if (!bookingRows.length) throw httpError(404, 'Booking not found');
  return { ...capacity, booking: bookingRows[0] };
};

export const lockCapacityForBookingGroup = async (tx, bookingGroupId) => {
  const references = await tx.booking.findMany({
    where: { bookingGroupId },
    select: { slot: { select: { capacityWindowId: true } } }
  });
  if (!references.length) throw httpError(404, 'Booking group not found');

  const capacityWindowIds = [...new Set(references.map(({ slot }) => slot.capacityWindowId))].sort();
  const capacities = [];
  for (const capacityWindowId of capacityWindowIds) {
    capacities.push(await lockCapacityWindow(tx, capacityWindowId));
  }

  const groupRows = await tx.$queryRaw`
    SELECT * FROM "BookingGroup" WHERE id = ${bookingGroupId} FOR UPDATE
  `;
  if (!groupRows.length) throw httpError(404, 'Booking group not found');
  const bookingRows = await tx.$queryRaw`
    SELECT * FROM "Booking" WHERE "bookingGroupId" = ${bookingGroupId} ORDER BY id FOR UPDATE
  `;
  return { group: groupRows[0], bookings: bookingRows, capacities };
};

export const sumActiveUnits = async (tx, capacityWindowId, now = new Date(), excludedBookingId = null) => {
  const bookings = await tx.booking.findMany({
    where: {
      slot: { is: { capacityWindowId } },
      OR: [
        { bookingStatus: 'CONFIRMED' },
        { bookingStatus: 'PENDING', expiresAt: { gt: now } }
      ],
      ...(excludedBookingId ? { id: { not: excludedBookingId } } : {})
    },
    select: { courtUnits: true }
  });
  return bookings.reduce((total, booking) => total + booking.courtUnits, 0);
};

export const updateCapacitySlotStatuses = async (tx, capacityWindowId, units) => {
  const status = units <= 0 ? 'AVAILABLE' : units === 1 ? 'PARTIALLY_BOOKED' : 'BOOKED';
  await tx.slot.updateMany({
    where: { capacityWindowId, status: { not: 'BLOCKED' } },
    data: { status }
  });
};

export const recalculateCapacitySlotStatuses = async (tx, capacityWindowId, now = new Date()) => {
  const units = await sumActiveUnits(tx, capacityWindowId, now);
  await updateCapacitySlotStatuses(tx, capacityWindowId, units);
  return units;
};

export const capacityResourceKey = (court) => court.sharedCourtGroupId
  ? `shared:${court.sharedCourtGroupId}`
  : `court:${court.id}`;

export const ensureCapacityWindow = async (tx, court, startTimeUTC, endTimeUTC) => {
  const resourceKey = capacityResourceKey(court);
  const capacityWindow = await tx.capacityWindow.upsert({
    where: {
      turfId_resourceKey_startTimeUTC: {
        turfId: court.turfId,
        resourceKey,
        startTimeUTC
      }
    },
    create: {
      turfId: court.turfId,
      resourceKey,
      startTimeUTC,
      endTimeUTC
    },
    update: {}
  });
  if (capacityWindow.endTimeUTC.getTime() !== endTimeUTC.getTime()) {
    const error = new Error('A capacity window already exists with a different end time');
    error.status = 409;
    throw error;
  }
  await lockCapacityWindow(tx, capacityWindow.id);
  return capacityWindow;
};

/**
 * Bulk form of ensureCapacityWindow, for generating many slots at once.
 * Takes [{ court, startTimeUTC, endTimeUTC }] and returns a Map keyed by
 * `${resourceKey}:${startISO}` -> capacity window. It runs a fixed number of queries
 * however many windows there are, so it fits inside the transaction timeout.
 */
export const ensureCapacityWindows = async (tx, entries) => {
  const wanted = new Map();
  for (const { court, startTimeUTC, endTimeUTC } of entries) {
    const resourceKey = capacityResourceKey(court);
    const key = `${resourceKey}:${startTimeUTC.toISOString()}`;
    const existing = wanted.get(key);
    if (existing && existing.endTimeUTC.getTime() !== endTimeUTC.getTime()) {
      throw httpError(409, 'Two slots in this request start together but end at different times');
    }
    if (!existing) wanted.set(key, { turfId: court.turfId, resourceKey, startTimeUTC, endTimeUTC });
  }
  const rows = [...wanted.values()];
  if (!rows.length) return new Map();

  const CHUNK = 1000;
  for (let i = 0; i < rows.length; i += CHUNK) {
    await tx.capacityWindow.createMany({ data: rows.slice(i, i + CHUNK), skipDuplicates: true });
  }

  const found = [];
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    found.push(...await tx.capacityWindow.findMany({
      where: { OR: chunk.map(({ turfId, resourceKey, startTimeUTC }) => ({ turfId, resourceKey, startTimeUTC })) }
    }));
  }

  const ids = found.map((window) => window.id);
  // Same lock order as single bookings (by id) so this cannot deadlock against them.
  await tx.$queryRaw`SELECT id FROM "CapacityWindow" WHERE id = ANY(${ids}::text[]) ORDER BY id FOR UPDATE`;

  const result = new Map();
  for (const window of found) {
    const key = `${window.resourceKey}:${window.startTimeUTC.toISOString()}`;
    if (window.endTimeUTC.getTime() !== wanted.get(key).endTimeUTC.getTime()) {
      throw httpError(409, 'A capacity window already exists with a different end time');
    }
    result.set(key, window);
  }
  return result;
};
