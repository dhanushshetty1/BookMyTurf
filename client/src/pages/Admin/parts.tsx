/* eslint-disable react-refresh/only-export-components -- the admin dashboard's shared parts and their context live together */
import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { apiErrorMessage } from '../../utils/apiError';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import type { AdminList } from './useAdminList';
import { statusLabel, type Tone } from './adminUtils';
import styles from './Admin.module.css';

export type Section = 'overview' | 'venues' | 'people' | 'bookings' | 'payments' | 'offers' | 'requests' | 'activity' | 'settings' | 'assistant';

/** What every section can reach: who is signed in, messages, and opening another record. */
export interface AdminCtx {
  isSuper: boolean;
  notify: (message: string, tone?: 'good' | 'bad') => void;
  /** Something changed: reload the overview counts and the open lists. */
  changed: () => void;
  reloadKey: number;
  go: (section: Section, status?: string, search?: string) => void;
  openVenue: (id: string) => void;
  openPerson: (id: string) => void;
}

export const AdminContext = createContext<AdminCtx | null>(null);
export const useAdmin = () => {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used inside the admin dashboard');
  return ctx;
};

/** Run a change: busy while it runs, a message when it is done, the error when it fails. Returns the result or undefined. */
export function useAction() {
  const { notify, changed } = useAdmin();
  const [busy, setBusy] = useState(false);
  const run = async <R,>(work: () => Promise<R>, success: string | ((result: R) => string), fallback = 'That did not work. Please try again.') => {
    setBusy(true);
    try {
      const result = await work();
      notify(typeof success === 'function' ? success(result) : success, 'good');
      changed();
      return result;
    } catch (err) {
      notify(apiErrorMessage(err, fallback), 'bad');
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export const Pill = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span className={`${styles.pill} ${styles[`pill_${tone}`]}`}>{children}</span>
);

export const StatusPill = ({ status, kind }: { status: string; kind?: 'refund' | 'request' | 'payment' }) => {
  const [label, tone] = statusLabel(status, kind);
  return <Pill tone={tone}>{label}</Pill>;
};

/** Search box plus filter chips above a list. */
export function Toolbar<T>({ list, placeholder, filters, field = 'status', children }: {
  list: AdminList<T>;
  placeholder: string;
  filters?: { value: string; label: string; count?: number }[];
  field?: 'status' | 'role';
  children?: ReactNode;
}) {
  const current = field === 'status' ? list.status : list.role;
  const set = field === 'status' ? list.setStatus : list.setRole;
  return (
    <div className={styles.toolbar}>
      {filters && (
        <div className={styles.chips} role="tablist" aria-label="Filter">
          {filters.map((f) => (
            <button key={f.value} type="button" role="tab" aria-selected={current === f.value} className={current === f.value ? styles.chipOn : styles.chip} onClick={() => set(f.value)}>
              {f.label}{f.count ? <span className={styles.chipCount}>{f.count}</span> : null}
            </button>
          ))}
        </div>
      )}
      <div className={styles.toolbarRight}>
        {children}
        <label className={styles.search}>
          <Search size={15} aria-hidden="true" />
          <input type="search" placeholder={placeholder} aria-label={placeholder} value={list.searchInput} onChange={(e) => list.setSearchInput(e.target.value)} />
        </label>
      </div>
    </div>
  );
}

export function Pager<T>({ list }: { list: AdminList<T> }) {
  const { data } = list;
  return (
    <div className={styles.pager}>
      <span>{data.total === 0 ? 'Nothing to show' : `${((data.page - 1) * data.pageSize + 1).toLocaleString('en-IN')}–${Math.min(data.page * data.pageSize, data.total).toLocaleString('en-IN')} of ${data.total.toLocaleString('en-IN')}`}</span>
      <div>
        <label>Rows
          <select value={list.pageSize} onChange={(e) => list.setPageSize(Number(e.target.value))}>
            {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <button type="button" aria-label="Previous page" disabled={data.page <= 1} onClick={() => list.setPage(Math.max(1, data.page - 1))}><ChevronLeft size={16} /></button>
        <span>Page {data.page} of {data.totalPages}</span>
        <button type="button" aria-label="Next page" disabled={data.page >= data.totalPages} onClick={() => list.setPage(Math.min(data.totalPages, data.page + 1))}><ChevronRight size={16} /></button>
      </div>
    </div>
  );
}

/** A table card: loading / error / empty states, then rows, then paging. */
export function ListCard<T>({ list, columns, empty, children }: { list: AdminList<T>; columns: string[]; empty: string; children: ReactNode }) {
  return (
    <div className={styles.card}>
      {list.error && <div className={styles.inlineError} role="alert">{list.error} <button type="button" onClick={list.reload}>Try again</button></div>}
      <div className={styles.tableWrap} aria-busy={list.loading}>
        <table className={styles.table}>
          <thead><tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {children}
            {!list.loading && !list.data.items.length && <tr><td colSpan={columns.length} className={styles.emptyRow}>{empty}</td></tr>}
            {list.loading && !list.data.items.length && <tr><td colSpan={columns.length} className={styles.emptyRow}>Loading…</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager list={list} />
    </div>
  );
}

export function Modal({ title, subtitle, onClose, children, footer, wide }: { title: string; subtitle?: string; onClose: () => void; children?: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEscapeKey(onClose, true);
  return (
    <div className={styles.overlay} onMouseDown={onClose}>
      <div className={`${styles.modal} ${wide ? styles.modalWide : ''}`} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <header className={styles.modalHead}>
          <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        {children && <div className={styles.modalBody}>{children}</div>}
        {footer && <footer className={styles.modalFoot}>{footer}</footer>}
      </div>
    </div>
  );
}

/** "Are you sure?" with the consequences spelled out. */
export function Confirm({ title, message, confirmLabel, danger, busy, onConfirm, onCancel, children }: {
  title: string; message: ReactNode; confirmLabel: string; danger?: boolean; busy?: boolean;
  onConfirm: () => void; onCancel: () => void; children?: ReactNode;
}) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={<>
        <button type="button" className={styles.btnGhost} onClick={onCancel} disabled={busy}>Keep as is</button>
        <button type="button" className={danger ? styles.btnDanger : styles.btnPrimary} onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
      </>}
    >
      <div className={styles.confirmText}>{message}</div>
      {children}
    </Modal>
  );
}

/** The panel that slides in from the right with one record's details. */
export function Drawer({ title, eyebrow, onClose, children, actions }: { title: string; eyebrow?: ReactNode; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  useEscapeKey(onClose, true);
  return (
    <div className={styles.drawerOverlay} onMouseDown={onClose}>
      <aside className={styles.drawer} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <header className={styles.drawerHead}>
          <div>{eyebrow && <div className={styles.drawerEyebrow}>{eyebrow}</div>}<h2>{title}</h2></div>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        {actions && <div className={styles.drawerActions}>{actions}</div>}
        <div className={styles.drawerBody}>{children}</div>
      </aside>
    </div>
  );
}

export const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className={styles.fact}><span>{label}</span><strong>{children}</strong></div>
);

export const PanelTitle = ({ children, right }: { children: ReactNode; right?: ReactNode }) => (
  <div className={styles.panelTitle}><h3>{children}</h3>{right}</div>
);

/** A link-styled button that opens another record. */
export const RecordLink = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button type="button" className={styles.recordLink} onClick={(e) => { e.stopPropagation(); onClick(); }}>{children}</button>
);
