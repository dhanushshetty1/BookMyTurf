type ValidationIssue = { field?: string; message?: string };
type ApiErrorShape = { response?: { data?: { message?: string; errors?: ValidationIssue[] } } };

/** "body.contactNumber" → "Contact number". */
const humanizeField = (field: string) => {
  const last = field.split('.').pop() || field;
  const words = last.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * User-facing message from an API error. Validation failures name the field
 * ("Guest phone: Phone number must be exactly 10 digits") instead of the
 * generic "Validation failed".
 */
export const apiErrorMessage = (err: unknown, fallback: string) => {
  const data = (err as ApiErrorShape)?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length) {
    return data.errors
      .map((item) => (item.field ? `${humanizeField(item.field)}: ${item.message}` : item.message))
      .filter(Boolean)
      .join(' · ') || fallback;
  }
  return data?.message ? String(data.message) : fallback;
};
