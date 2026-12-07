import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react-native';
import { Alert, Badge, Button, Chip, IconButton, Input } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { apiErrorMessage } from '../../services/api';
import { statusLabel } from '../../utils/adminLabels';

export type AdminSection = 'overview' | 'venues' | 'people' | 'bookings' | 'payments' | 'offers' | 'requests' | 'activity' | 'settings' | 'assistant';

/** What every admin section can reach. */
export interface AdminCtx {
  isSuper: boolean;
  currentUserId?: string;
  reloadKey: number;
  notify: (message: string, tone?: 'success' | 'error') => void;
  /** Something changed: reload the overview and the open lists. */
  changed: () => void;
  go: (section: AdminSection, status?: string, search?: string) => void;
  openVenue: (id: string) => void;
  openPerson: (id: string) => void;
}

export const AdminContext = createContext<AdminCtx | null>(null);
export const useAdmin = () => {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used inside the admin screen');
  return ctx;
};

type PageResult<T> = { items: T[]; page: number; pageSize: number; total: number; totalPages: number };
const EMPTY: PageResult<never> = { items: [], page: 1, pageSize: 25, total: 0, totalPages: 1 };

/** One paged, searchable admin list (same behaviour as the website's useAdminList). */
export function useAdminList<T>(
  fetcher: (params: Record<string, string>) => Promise<PageResult<T>>,
  { status: initialStatus = '', role: initialRole = '', search: initialSearch = '' }: { status?: string; role?: string; search?: string } = {},
) {
  const { reloadKey } = useAdmin();
  const [data, setData] = useState<PageResult<T>>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [status, setStatusState] = useState(initialStatus);
  const [role, setRoleState] = useState(initialRole);
  const [page, setPage] = useState(1);
  const [localKey, setLocalKey] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const result = await fetcher({ search, status, role, page: String(page), pageSize: '25' });
      if (id === latest.current) { setData(result); setError(''); }
    } catch (err) {
      if (id === latest.current) setError(apiErrorMessage(err, 'Could not load this list. Check your connection and try again.'));
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [fetcher, search, status, role, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey, localKey]);

  return {
    data, loading, error, searchInput, setSearchInput,
    status, setStatus: (next: string) => { setStatusState(next); setPage(1); },
    role, setRole: (next: string) => { setRoleState(next); setPage(1); },
    page, setPage,
    reload: () => setLocalKey((k) => k + 1),
  };
}
export type AdminListState<T> = ReturnType<typeof useAdminList<T>>;

/**
 * Run a change. On success: a message, everything reloads, and the result comes back.
 * On failure the error is kept here (shown where the action was taken) and undefined comes back.
 */
export function useAction() {
  const { notify, changed } = useAdmin();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async <R,>(work: () => Promise<R>, success: string | ((result: R) => string), fallback = 'That did not work. Please try again.') => {
    setBusy(true);
    setError('');
    try {
      const result = await work();
      notify(typeof success === 'function' ? success(result) : success);
      changed();
      return result;
    } catch (err) {
      setError(apiErrorMessage(err, fallback));
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

const BADGE_TONE = { success: 'success', warning: 'warning', danger: 'danger', info: 'info', neutral: 'neutral' } as const;

export const StatusBadge = ({ status, kind }: { status: string; kind?: 'refund' | 'request' | 'payment' }) => {
  const [label, tone] = statusLabel(status, kind);
  return <Badge label={label.toUpperCase()} tone={BADGE_TONE[tone]} />;
};

/** Search box and filter chips above a list. */
export function ListControls<T>({ list, placeholder, filters, field = 'status' }: {
  list: AdminListState<T>; placeholder: string; field?: 'status' | 'role';
  filters?: { value: string; label: string; count?: number }[];
}) {
  useTheme();
  const current = field === 'status' ? list.status : list.role;
  const set = field === 'status' ? list.setStatus : list.setRole;
  return (
    <View>
      <Input icon={Search} placeholder={placeholder} value={list.searchInput} onChangeText={list.setSearchInput} autoCapitalize="none" autoCorrect={false} containerStyle={{ marginBottom: space.sm }} />
      {filters ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingBottom: space.md }}>
          {filters.map((f) => <Chip key={f.value} label={f.count ? `${f.label} · ${f.count}` : f.label} active={current === f.value} onPress={() => set(f.value)} />)}
        </ScrollView>
      ) : null}
      <Alert message={list.error} style={{ marginBottom: space.sm }} />
    </View>
  );
}

export function Pager<T>({ list }: { list: AdminListState<T> }) {
  useTheme();
  const { data } = list;
  if (data.totalPages <= 1) return data.total ? <Text style={[type.small, styles.pagerText]}>{data.total} in all</Text> : null;
  return (
    <View style={styles.pager}>
      <IconButton icon={ChevronLeft} label="Previous page" disabled={data.page <= 1} onPress={() => list.setPage(Math.max(1, data.page - 1))} size={38} />
      <Text style={type.small}>Page {data.page} of {data.totalPages} · {data.total} in all</Text>
      <IconButton icon={ChevronRight} label="Next page" disabled={data.page >= data.totalPages} onPress={() => list.setPage(Math.min(data.totalPages, data.page + 1))} size={38} />
    </View>
  );
}

/** A tappable record card in an admin list. */
export function RecordCard({ onPress, children, label }: { onPress?: () => void; children: React.ReactNode; label?: string }) {
  useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label} style={({ pressed }) => [styles.record, pressed && onPress && { borderColor: colors.accent }]}>
      {children}
    </Pressable>
  );
}

/** A confirm step shown in place of a sheet's content (sheets can't stack another dialog on top). */
export function InlineConfirm({ title, message, confirmLabel, danger, busy, error, onConfirm, onCancel, children }: {
  title: string; message: string; confirmLabel: string; danger?: boolean; busy?: boolean; error?: string;
  onConfirm: () => void; onCancel: () => void; children?: React.ReactNode;
}) {
  useTheme();
  return (
    <View style={[styles.confirm, danger && { borderColor: colors.danger }]}>
      <Text style={type.h3}>{title}</Text>
      <Text style={[type.body, { color: colors.inkSoft }]}>{message}</Text>
      {children}
      <Alert message={error} />
      <View style={{ gap: space.sm }}>
        <Button title={confirmLabel} variant={danger ? 'danger' : 'primary'} loading={busy} onPress={onConfirm} />
        <Button title="Keep as is" variant="secondary" disabled={busy} onPress={onCancel} />
      </View>
    </View>
  );
}

export const Fact = ({ label, value }: { label: string; value: string }) => {
  useTheme();
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
};

export const LinkLine = ({ label, onPress }: { label: string; onPress: () => void }) => {
  useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
};

export const styles = createStyles(() => ({
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.md },
  pagerText: { textAlign: 'center', marginTop: space.md },
  record: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md, marginBottom: space.sm, gap: 4 },
  confirm: { gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.accent, backgroundColor: colors.surface },
  fact: { flex: 1, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surfaceHigh, gap: 2 },
  factLabel: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.muted },
  factValue: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  link: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.accent },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  block: { gap: space.sm, padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginTop: space.md },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  secret: { fontFamily: fonts.bodyBold, fontSize: 22, letterSpacing: 2, textAlign: 'center', color: colors.ink, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surfaceHigh },
}));
