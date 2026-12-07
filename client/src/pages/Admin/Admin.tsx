import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  Activity as ActivityIcon, BadgeCheck, Building2, CalendarDays, CreditCard, LayoutDashboard, LogOut, RotateCcw, Settings as SettingsIcon, Sparkles, TicketPercent, Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { RootState } from '../../store';
import { useLogoutConfirm } from '../../features/auth/useLogoutConfirm';
import { adminService } from '../../services/adminService';
import { apiErrorMessage } from '../../utils/apiError';
import type { AdminOverview } from './adminTypes';
import { initials } from './adminUtils';
import { AdminContext, type AdminCtx, type Section } from './parts';
import Overview from './sections/Overview';
import Venues, { VenueDrawer } from './sections/Venues';
import People, { PersonDrawer } from './sections/People';
import Bookings from './sections/Bookings';
import Payments from './sections/Payments';
import OwnerRequests from './sections/OwnerRequests';
import Activity from './sections/Activity';
import Settings from './sections/Settings';
import Offers from './sections/Offers';
import Assistant from './sections/Assistant';
import styles from './Admin.module.css';

const SECTIONS: { id: Section; label: string; icon: LucideIcon; title: string; subtitle: string; superOnly?: boolean }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, title: 'Overview', subtitle: 'What needs you, and how the platform is doing.' },
  { id: 'venues', label: 'Venues', icon: Building2, title: 'Venues', subtitle: 'Every venue: open, hide or pause it, and see its courts and bookings.' },
  { id: 'people', label: 'People', icon: Users, title: 'People', subtitle: 'Players, owners and the admin team.' },
  { id: 'bookings', label: 'Bookings', icon: CalendarDays, title: 'Bookings', subtitle: 'Every booking on the platform.' },
  { id: 'payments', label: 'Payments', icon: CreditCard, title: 'Payments & refunds', subtitle: 'Online payments, platform fees and refunds.' },
  { id: 'offers', label: 'Offers', icon: TicketPercent, title: 'Offers', subtitle: 'Platform offers, every venue\'s offers, and what venues may offer.' },
  { id: 'requests', label: 'Owner requests', icon: BadgeCheck, title: 'Owner requests', subtitle: 'People who want to list their venue.', superOnly: true },
  { id: 'activity', label: 'Activity log', icon: ActivityIcon, title: 'Activity log', subtitle: 'Every change made from this dashboard.', superOnly: true },
  { id: 'settings', label: 'Settings', icon: SettingsIcon, title: 'Platform settings', subtitle: 'Rules that apply to every venue and player, and refunds when players cancel.' },
  { id: 'assistant', label: 'Assistant', icon: Sparkles, title: 'Assistant', subtitle: 'How the chat assistant is used, what it costs, and answers to improve.', superOnly: true },
];

type Toast = { id: number; message: string; tone: 'good' | 'bad' };

/** The admin dashboard: platform control for the super admin (staff admins can look and cancel bookings). */
export default function Admin() {
  const user = useSelector((state: RootState) => state.auth.user);
  const { askLogout, logoutDialog } = useLogoutConfirm();
  const isSuper = user?.role === 'SUPER_ADMIN';
  const [section, setSection] = useState<Section>('overview');
  // A filter or search to open a section with (from an Overview card or the assistant); the section key remounts it.
  const [preset, setPreset] = useState<{ status: string; search: string; n: number }>({ status: '', search: '', n: 0 });
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [overviewError, setOverviewError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [venueId, setVenueId] = useState<string | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try { setOverview(await adminService.overview()); setOverviewError(''); }
    catch (err) { setOverviewError(apiErrorMessage(err, 'Could not load the overview.')); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loadOverview only sets state after its request resolves
    void loadOverview();
  }, [loadOverview, reloadKey]);

  const ctx = useMemo<AdminCtx>(() => ({
    isSuper,
    reloadKey,
    notify: (message, tone = 'good') => {
      const id = Date.now() + Math.random();
      setToasts((list) => [...list.slice(-2), { id, message, tone }]);
      window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), tone === 'bad' ? 8000 : 4500);
    },
    changed: () => setReloadKey((k) => k + 1),
    go: (next, status = '', search = '') => { setSection(next); setPreset((p) => ({ status, search, n: p.n + 1 })); setVenueId(null); setPersonId(null); },
    openVenue: (id) => { setPersonId(null); setVenueId(id); },
    openPerson: (id) => { setVenueId(null); setPersonId(id); },
  }), [isSuper, reloadKey]);

  // Opened on a section, maybe with a search (the assistant's buttons): go there once, then forget it.
  const location = useLocation();
  const navigate = useNavigate();
  const link = location.state as { adminSection?: Section; adminSearch?: string } | null;
  useEffect(() => {
    if (!link?.adminSection) return;
    ctx.go(link.adminSection, '', link.adminSearch || '');
    navigate(location.pathname, { replace: true, state: null });
  }, [link?.adminSection, link?.adminSearch, ctx, navigate, location.pathname]);

  if (!user || !['ADMIN', 'SUPER_ADMIN'].includes(user.role)) return <Navigate to="/login" replace />;

  const visible = SECTIONS.filter((s) => !s.superOnly || isSuper);
  const current = visible.find((s) => s.id === section) || visible[0];
  const badges: Partial<Record<Section, number>> = {
    requests: overview?.attention.ownerRequests,
    payments: overview?.attention.refundsNeedingHelp,
    venues: overview?.attention.venuesWithoutSlots,
  };
  const sectionKey = `${current.id}-${preset.n}`;
  const status = preset.status;
  const search = preset.search;

  return (
    <AdminContext.Provider value={ctx}>
      <div className={styles.shell}>
        <aside className={styles.sidebar}>
          <div className={styles.brand}>
            <img src="/TurfArena-white.png" alt="TurfArena" />
            <span>Platform control</span>
          </div>
          <nav aria-label="Admin sections">
            {visible.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-current={current.id === id ? 'page' : undefined} className={current.id === id ? styles.navOn : styles.nav} onClick={() => ctx.go(id)}>
                <Icon size={18} /> <span>{label}</span>
                {badges[id] ? <span className={styles.navBadge} aria-label={`${badges[id]} need attention`}>{badges[id]}</span> : null}
              </button>
            ))}
          </nav>
          <div className={styles.me}>
            <span className={styles.avatar} aria-hidden="true">{initials(user.name)}</span>
            <div><strong>{user.name}</strong><small>{isSuper ? 'Super admin' : 'Staff admin'}</small></div>
            <button type="button" className={styles.iconBtnDark} aria-label="Log out" title="Log out" onClick={askLogout}><LogOut size={17} /></button>
          </div>
        </aside>

        <main className={styles.main}>
          <header className={styles.header}>
            <div>
              <h1>{current.title}</h1>
              <p>{current.subtitle}</p>
            </div>
            <button type="button" className={styles.btnGhost} onClick={ctx.changed}><RotateCcw size={15} /> Refresh</button>
          </header>

          <div key={sectionKey}>
            {current.id === 'overview' && <Overview data={overview} error={overviewError} onRetry={ctx.changed} />}
            {current.id === 'venues' && <Venues initialStatus={status} initialSearch={search} />}
            {current.id === 'people' && <People initialStatus={status} initialSearch={search} />}
            {current.id === 'bookings' && <Bookings initialStatus={status} initialSearch={search} />}
            {current.id === 'payments' && <Payments initialStatus={status} initialSearch={search} attentionCount={overview?.attention.refundsNeedingHelp || 0} />}
            {current.id === 'offers' && <Offers />}
            {current.id === 'requests' && <OwnerRequests initialStatus={status} waiting={overview?.attention.ownerRequests || 0} />}
            {current.id === 'activity' && <Activity initialSearch={search} />}
            {current.id === 'settings' && <Settings />}
            {current.id === 'assistant' && <Assistant />}
          </div>
        </main>

        {venueId && <VenueDrawer id={venueId} onClose={() => setVenueId(null)} />}
        {personId && <PersonDrawer id={personId} currentUserId={user.id} onClose={() => setPersonId(null)} />}

        <div className={styles.toasts} aria-live="polite">
          {toasts.map((t) => <div key={t.id} className={t.tone === 'bad' ? styles.toastBad : styles.toast} role={t.tone === 'bad' ? 'alert' : 'status'}>{t.message}</div>)}
        </div>
        {logoutDialog}
      </div>
    </AdminContext.Provider>
  );
}
