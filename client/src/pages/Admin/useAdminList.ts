import { useCallback, useEffect, useRef, useState } from 'react';
import { apiErrorMessage } from '../../utils/apiError';
import type { PageResult } from './adminTypes';

const empty = <T,>(): PageResult<T> => ({ items: [], page: 1, pageSize: 25, total: 0, totalPages: 1 });

/**
 * One paged, searchable admin list. Search waits for a pause in typing; a newer request
 * always wins over a slower older one. `reloadKey` changes reload the current page.
 */
export function useAdminList<T>(
  fetcher: (params: Record<string, string>) => Promise<PageResult<T>>,
  { status: initialStatus = '', role: initialRole = '', search: initialSearch = '', reloadKey = 0 }: { status?: string; role?: string; search?: string; reloadKey?: number } = {},
) {
  const [data, setData] = useState<PageResult<T>>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [status, setStatusState] = useState(initialStatus);
  const [role, setRoleState] = useState(initialRole);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(25);
  const [localKey, setLocalKey] = useState(0);
  const latest = useRef(0);

  // Search once typing pauses.
  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const result = await fetcher({ search, status, role, page: String(page), pageSize: String(pageSize) });
      if (id === latest.current) { setData(result); setError(''); }
    } catch (err) {
      if (id === latest.current) setError(apiErrorMessage(err, 'Could not load this list. Check your connection and try again.'));
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [fetcher, search, status, role, page, pageSize]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey, localKey]);

  return {
    data, loading, error,
    searchInput, setSearchInput,
    status, setStatus: (next: string) => { setStatusState(next); setPage(1); },
    role, setRole: (next: string) => { setRoleState(next); setPage(1); },
    page, setPage,
    pageSize, setPageSize: (next: number) => { setPageSizeState(next); setPage(1); },
    reload: () => setLocalKey((k) => k + 1),
  };
}

export type AdminList<T> = ReturnType<typeof useAdminList<T>>;
