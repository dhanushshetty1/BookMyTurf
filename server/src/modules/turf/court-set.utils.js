// Naming and ordering of the courts in a court set ("Court 1" … "Court 8").

const NUMBERED = /^(.*?)\s*(\d+)$/;

/** "Court 12" → { prefix: 'Court', number: 12 }; null for a name without a trailing number. */
export const parseCourtNumber = (name) => {
  const match = NUMBERED.exec(String(name || '').trim());
  return match ? { prefix: match[1].trim(), number: Number(match[2]) } : null;
};

/** Natural order, so "Court 2" comes before "Court 10". */
export const compareCourtNames = (a, b) => String(a || '').localeCompare(String(b || ''), 'en', { numeric: true, sensitivity: 'base' });

/**
 * Names for `count` more courts in a set: continue the existing numbering ("Court 9", "Court 10")
 * with the prefix the set already uses, or `fallbackPrefix` for a new set.
 */
export const nextCourtNames = (existingNames, count, fallbackPrefix = 'Court') => {
  const numbered = existingNames.map(parseCourtNumber).filter(Boolean);
  const prefixCounts = new Map();
  for (const { prefix } of numbered) prefixCounts.set(prefix, (prefixCounts.get(prefix) || 0) + 1);
  const prefix = [...prefixCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || fallbackPrefix;
  const start = numbered.filter((n) => n.prefix === prefix).reduce((max, n) => Math.max(max, n.number), 0) + 1;
  return Array.from({ length: count }, (_, i) => `${prefix} ${start + i}`.trim());
};
