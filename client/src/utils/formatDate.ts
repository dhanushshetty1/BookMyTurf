const parseDate = (dateInput: string | Date): Date => {
  if (dateInput instanceof Date) return dateInput;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateInput);
  if (dateOnly) {
    return new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 6));
  }
  return new Date(dateInput);
};

export const formatDate = (dateInput: string | Date | null | undefined): string => {
  if (!dateInput) return '';

  const parsed = parseDate(dateInput);
  if (Number.isNaN(parsed.getTime())) return '';

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(parsed);
};

/** "Sat, 12 Dec" (India date), as the app shows days. */
export const formatDayLabel = (dateInput: string | Date | null | undefined): string => {
  if (!dateInput) return '';
  const parsed = parseDate(dateInput);
  if (Number.isNaN(parsed.getTime())) return '';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
    .formatToParts(parsed).map((p) => [p.type, p.value]));
  const thisYear = new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date());
  return `${parts.weekday}, ${parts.day} ${parts.month}${parts.year !== thisYear ? ` ${parts.year}` : ''}`;
};

export const formatDateLabel = (dateInput: string | Date | null | undefined): string => {
  if (!dateInput) return '';

  const parsed = parseDate(dateInput);
  if (Number.isNaN(parsed.getTime())) return '';

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(parsed);
};

export const toIsoDateKey = (dateInput: string | Date | null | undefined): string => {
  if (!dateInput) return '';

  if (typeof dateInput === 'string') {
    const dateOnly = /^(\d{4}-\d{2}-\d{2})$/.exec(dateInput);
    if (dateOnly) return dateOnly[1];
  }
  const parsed = parseDate(dateInput);
  if (Number.isNaN(parsed.getTime())) return '';

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(parsed);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};
