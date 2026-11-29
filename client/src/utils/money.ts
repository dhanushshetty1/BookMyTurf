/** "Rs 1,200" with Indian digit grouping. Same as the mobile app's `rupees`, so both show the same amounts. */
export const rupees = (value: number | string | null | undefined) => `Rs ${Number(value || 0).toLocaleString('en-IN')}`;

/** "Cricket", "Cricket / Football" from a court type such as CRICKET_FOOTBALL. Same as the mobile app's `sportLabel`. */
export const sportLabel = (type?: string | null) =>
  (type ? type.split('_').map((word) => word.charAt(0) + word.slice(1).toLowerCase()).join(' / ') : '');
