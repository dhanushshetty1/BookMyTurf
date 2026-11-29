export type GeoPoint = { latitude: number; longitude: number };

/** Great-circle distance in km from `from` to a turf, or null when either position is unknown. */
export const distanceKm = (from: GeoPoint | null, turf: { latitude?: unknown; longitude?: unknown }): number | null => {
  if (!from || typeof turf.latitude !== 'number' || typeof turf.longitude !== 'number') return null;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(turf.latitude - from.latitude);
  const dLng = rad(turf.longitude - from.longitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(from.latitude)) * Math.cos(rad(turf.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};
