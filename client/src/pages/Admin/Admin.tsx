import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  Activity as ActivityIcon, BadgeCheck, Building2, CalendarDays, CreditCard, LayoutDashboard, LogOut, RotateCcw, Settings as SettingsIcon, Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { RootState } from '../../store';
import { logout } from '../../features/auth/authSlice';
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
import styles from './Admin.module.css';

const SECTIONS: { id: Section; label: string; icon: LucideIcon; title: string; subtitle: string; superOnly?: boolean }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, title: 'Overview', subtitle: 'What needs you, and how the platform is doing.' },
  { id: 'venues', label: 'Venues', icon: Building2, title: 'Venues', subtitle: 'Every venue: open, hide or pause it, and see its courts and bookings.' },
  { id: 'people', label: 'People', icon: Users, title: 'People', subtitle: 'Players, owners and the admin team.' },
  { id: 'bookings', label: 'Bookings', icon: CalendarDays, title: 'Bookings', subtitle: 'Every booking on the platform.' },
  { id: 'payments', label: 'Payments', icon: CreditCard, title: 'Payments & refunds', subtitle: 'Online payments, platform fees and refunds.' },
  { id: 'requests', label: 'Owner requests', icon: BadgeCheck, title: 'Owner requests', subtitle: 'People who want to list their venue.', superOnly: true },
  { id: 'activity', label: 'Activity log', icon: ActivityIcon, title: 'Activity log', subtitle: 'Every change made from this dashboard.', superOnly: true },
  { id: 'settings', label: 'Settings', icon: SettingsIcon, title: 'Platform settings', subtitle: 'Rules that apply to every venue and player.' },
];

type Toast = { id: number; message: string; tone: 'good' | 'bad' };

/** The admin dashboard: platform control for the super admin (staff admins can look and cancel bookings). */
export default function Admin() {
  const user = useSelector((state: RootState) => state.auth.user);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const isSuper = user?.role === 'SUPER_ADMIN';
  const [section, setSection] = useState<Section>('overview');
  // A filter to open a section with (from an Overview card); the section key remounts it.
  const [preset, setPreset] = useState<{ status: string; n: number }>({ status: '', n: 0 });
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
    go: (next, status = '') => { setSection(next); setPreset((p) => ({ status, n: p.n + 1 })); setVenueId(null); setPersonId(null); },
    openVenue: (id) => { setPersonId(null); setVenueId(id); },
    openPerson: (id) => { setVenueId(null); setPersonId(id); },
  }), [isSuper, reloadKey]);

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
            <button type="button" className={styles.iconBtnDark} aria-label="Log out" title="Log out" onClick={() => { dispatch(logout()); navigate('/login'); }}><LogOut size={17} /></button>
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
            {current.id === 'venues' && <Venues initialStatus={status} />}
            {current.id === 'people' && <People initialStatus={status} />}
            {current.id === 'bookings' && <Bookings initialStatus={status} />}
            {current.id === 'payments' && <Payments initialStatus={status} attentionCount={overview?.attention.refundsNeedingHelp || 0} />}
            {current.id === 'requests' && <OwnerRequests initialStatus={status} waiting={overview?.attention.ownerRequests || 0} />}
            {current.id === 'activity' && <Activity />}
            {current.id === 'settings' && <Settings />}
          </div>
        </main>

        {venueId && <VenueDrawer id={venueId} onClose={() => setVenueId(null)} />}
        {personId && <PersonDrawer id={personId} currentUserId={user.id} onClose={() => setPersonId(null)} />}

        <div className={styles.toasts} aria-live="polite">
          {toasts.map((t) => <div key={t.id} className={t.tone === 'bad' ? styles.toastBad : styles.toast} role={t.tone === 'bad' ? 'alert' : 'status'}>{t.message}</div>)}
        </div>
      </div>
    </AdminContext.Provider>
  );
}
