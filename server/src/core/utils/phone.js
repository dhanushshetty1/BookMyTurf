import { z } from 'zod';

/**
 * Phone numbers are stored as exactly 10 digits (Indian numbers, no country code).
 *
 * Input is forgiving so existing clients keep working: spaces, dashes, dots and
 * brackets are stripped, and a "+91"/"91" country code or a leading trunk "0" is
 * removed. "+91 98765-43210", "098765 43210" and "9876543210" all become "9876543210".
 */
export const PHONE_DIGITS = 10;
export const PHONE_MESSAGE = 'Phone number must be exactly 10 digits';

export const normalizePhone = (value) => {
  if (typeof value !== 'string') return value;
  let digits = value.trim().replace(/[\s\-().]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (/^91\d{10}$/.test(digits)) digits = digits.slice(2);
  else if (/^0\d{10}$/.test(digits)) digits = digits.slice(1);
  return digits;
};

export const isValidPhone = (value) => typeof value === 'string' && /^\d{10}$/.test(normalizePhone(value));

/** Required 10-digit phone. */
export const phoneSchema = z.preprocess(normalizePhone, z.string({ error: 'Phone number is required' }).regex(/^\d{10}$/, PHONE_MESSAGE));

/** Optional 10-digit phone; an empty string or null means "not provided". */
export const optionalPhoneSchema = z.preprocess((value) => {
  if (value === null || value === undefined) return undefined;
  const normalized = normalizePhone(value);
  return normalized === '' ? undefined : normalized;
}, z.string().regex(/^\d{10}$/, PHONE_MESSAGE).optional());
