/**
 * Phone numbers are exactly 10 digits everywhere (mirrors server/src/core/utils/phone.js).
 * Inputs only accept digits and stop at 10, so users can't type an invalid length.
 */
export const PHONE_DIGITS = 10;
export const PHONE_ERROR = 'Phone number must be exactly 10 digits.';

/** For onChangeText: keeps digits only, capped at 10. */
export const sanitizePhoneInput = (value: string) => value.replace(/\D/g, '').slice(0, PHONE_DIGITS);

/** For pre-filling stored values: "+91 98765 43210" / "098765 43210" → "9876543210". */
export const toPhoneDigits = (value?: string | null) => {
  let digits = (value || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, PHONE_DIGITS);
};

export const isValidPhone = (value: string) => /^\d{10}$/.test(value.trim());

/** Shared props for every phone <Input>. */
export const phoneInputProps = {
  keyboardType: 'number-pad',
  maxLength: PHONE_DIGITS,
  autoComplete: 'tel',
  textContentType: 'telephoneNumber',
  placeholder: '10-digit mobile number',
} as const;
