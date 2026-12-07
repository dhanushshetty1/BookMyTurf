/** Page and page size from a list request (1–100 rows per page), and how many rows to skip. */
export const pageOptions = ({ page = 1, pageSize = 25 }) => {
  const safePage = Math.min(1_000_000, Math.max(1, Math.floor(Number(page) || 1)));
  const safePageSize = Math.min(100, Math.max(1, Math.floor(Number(pageSize) || 25)));
  return { page: safePage, pageSize: safePageSize, skip: (safePage - 1) * safePageSize };
};

/** One page of a list, as the dashboards read it. */
export const paginated = (items, total, page, pageSize) => ({
  items,
  page,
  pageSize,
  total,
  totalPages: Math.max(1, Math.ceil(total / pageSize)),
});
