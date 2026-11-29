/**
 * Client-side mirrors of the server's turf rules (server/src/modules/turf/turf.validation.js),
 * so owners see problems before saving. The server remains the source of truth.
 */

const GOOGLE_MAPS_URL = /^https?:\/\/((www\.)?google\.[a-z.]{2,6}\/maps|maps\.google\.[a-z.]{2,6}|goo\.gl\/maps|maps\.app\.goo\.gl)(\/|\?|$)/i;

export const isValidGoogleMapsUrl = (value: string) => GOOGLE_MAPS_URL.test(value.trim());
