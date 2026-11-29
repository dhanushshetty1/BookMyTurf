import { isWeekendKey, toIsoDateKey } from './format';

export type BookingType = 'FULL' | 'HALF';

export const courtRateForDate = (court: any, dateKey: string | null) => {
  if (!court) return 0;
  if (isWeekendKey(dateKey)) return court.weekendPricePerHour || court.pricePerHour || 0;
  return court.pricePerHour || 0;
};

export const halfCourtRateForDate = (court: any, dateKey: string | null): number | null => {
  if (!court?.allowHalfCourtBooking) return null;
  if (isWeekendKey(dateKey)) {
    return court.halfCourtWeekendPricePerHour || court.halfCourtPricePerHour
      || Math.ceil((court.weekendPricePerHour || court.pricePerHour || 0) / 2);
  }
  return court.halfCourtPricePerHour || Math.ceil((court.pricePerHour || 0) / 2);
};

/** Amount for a slot's whole duration, matching the server's calculation. */
export const bookingAmountForSlot = (court: any, slot: any, type: BookingType) => {
  if (!court || !slot) return 0;
  const durationMinutes = (new Date(slot.endTimeUTC).getTime() - new Date(slot.startTimeUTC).getTime()) / 60_000;
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) return 0;
  const dateKey = toIsoDateKey(slot.startTimeUTC);
  const storedRate = Number(slot.price);
  const fullHourlyRate = Number.isFinite(storedRate) && storedRate > 0 ? storedRate : courtRateForDate(court, dateKey);
  let hourlyRate = fullHourlyRate;
  if (type === 'HALF') {
    const explicitHalfRate = isWeekendKey(dateKey)
      ? court.halfCourtWeekendPricePerHour || court.halfCourtPricePerHour
      : court.halfCourtPricePerHour;
    hourlyRate = explicitHalfRate || Math.ceil(fullHourlyRate / 2);
  }
  return Math.round(hourlyRate * durationMinutes / 60 * 100) / 100;
};

export const isSlotOpen = (court: any, slot: any, now: number) =>
  new Date(slot.startTimeUTC).getTime() > now
  && (slot.status === 'AVAILABLE' || (slot.status === 'PARTIALLY_BOOKED' && court?.allowHalfCourtBooking));

/**
 * Bookable slots in the booking window (today and the next 6 days). The turf list sends the count (`openSlotCount`) with
 * only the next few slots; counting the slots is the fallback for older servers.
 */
export const openSlotCount = (court: any, now: number): number =>
  typeof court?.openSlotCount === 'number'
    ? court.openSlotCount
    : (court?.slots || []).filter((slot: any) => isSlotOpen(court, slot, now)).length;

/** Cheapest full and half court hourly rate for today across active courts. */
export const todayRates = (turf: any, now: number) => {
  const todayKey = toIsoDateKey(new Date(now));
  const active = (turf?.courts || []).filter((c: any) => c.status === 'ACTIVE');
  const full = active.map((c: any) => Number(courtRateForDate(c, todayKey))).filter((n: number) => n > 0);
  const half = active.map((c: any) => halfCourtRateForDate(c, todayKey)).filter((n: number | null): n is number => Boolean(n && n > 0));
  return {
    fullCourt: full.length ? Math.min(...full) : null,
    halfCourt: half.length ? Math.min(...half) : null,
  };
};

export const firstDisplayDate = (court: any, now: number) => {
  const slots = [...(court?.slots || [])]
    .filter((slot: any) => isSlotOpen(court, slot, now))
    .sort((a: any, b: any) => new Date(a.startTimeUTC).getTime() - new Date(b.startTimeUTC).getTime());
  const first = slots.find((slot: any) => slot.status === 'AVAILABLE') || slots[0];
  return first ? toIsoDateKey(first.startTimeUTC) : null;
};
