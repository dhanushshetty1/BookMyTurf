// Watch codes: six characters people read aloud or type, without look-alikes (0/O, 1/I/L).
import { randomInt } from 'node:crypto';

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** A new random code (31^6 ≈ 887 million, so guessing one is impractical under the miss limit). */
export const newWatchCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

/** What someone typed ("k7m 4qx", "K7M-4QX") as a code, or null when it can't be one. */
export const normalizeWatchCode = (input) => {
  const code = String(input ?? '').toUpperCase().replace(/[\s-]/g, '');
  return CODE_PATTERN.test(code) ? code : null;
};
