import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LogOut, RefreshCw } from 'lucide-react-native';
import { Alert, Chip, IconButton } from '../components/ui';
import { useLogoutConfirm } from '../components/auth/useLogoutConfirm';
import { colors, space, type, createStyles } from '../components/ui/theme';
import { useTheme } from '../components/ui/useTheme';
import { brandMark } from '../components/ui/brand';
import { adminService } from '../services';
import { apiErrorMessage } from '../services/api';
import { useAppSelector } from '../store';
import { AdminContext, type AdminCtx, type AdminSection } from '../components/admin/shared';
import { AdminOverview, type AdminOverviewData } from '../components/admin/AdminOverview';
import { AdminVenues, VenueSheet } from '../components/admin/AdminVenues';
import { AdminPeople, PersonSheet } from '../components/admin/AdminPeople';
import { AdminActivity, AdminBookings, AdminPayments, AdminRequests } from '../components/admin/AdminLists';
import { AdminSettings } from '../components/admin/AdminSettings';
import { AdminOffers } from '../components/admin/AdminOffers';
import { AdminAssistant } from '../components/admin/AdminAssistant';

const SECTIONS: { id: AdminSection; label: string; title: string; superOnly?: boolean }[] = [
  { id: 'overview', label: 'Overview', title: 'Overview' },
  { id: 'venues', label: 'Venues', title: 'Venues' },
  { id: 'people', label: 'People', title: 'People' },
  { id: 'bookings', label: 'Bookings', title: 'Bookings' },
  { id: 'payments', label: 'Payments', title: 'Payments & refunds' },
  { id: 'offers', label: 'Offers', title: 'Offers' },
  { id: 'requests', label: 'Owner requests', title: 'Owner requests', superOnly: true },
  { id: 'activity', label: 'Activity', title: 'Activity log', superOnly: true },
  { id: 'settings', label: 'Settings', title: 'Platform settings' },
  { id: 'assistant', label: 'Assistant', title: 'Assistant', superOnly: true },
];

/** Platform control for the super admin (staff admins can look and cancel bookings). Same as the website's /admin. */
export default function AdminScreen() {
  useTheme();
  const user = useAppSelector((s) => s.auth.user);
  const isSuper = user?.role === 'SUPER_ADMIN';
  const [section, setSection] = useState<AdminSection>('overview');
  const [preset, setPreset] = useState({ status: '', search: '', n: 0 });
  // The assistant's buttons open a section, maybe with a search (`n` changes on every tap).
  const link = useLocalSearchParams<{ section?: string; search?: string; n?: string }>();
  const linkKey = link.section ? `${link.section}:${link.search ?? ''}:${link.n ?? ''}` : null;
  const [appliedLink, setAppliedLink] = useState<string | null>(null);
  if (linkKey && linkKey !== appliedLink && SECTIONS.some((s) => s.id === link.section)) {
    setAppliedLink(linkKey);
    setSection(link.section as AdminSection);
    setPreset((p) => ({ status: '', search: link.search || '', n: p.n + 1 }));
  }
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [overviewError, setOverviewError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const [venueId, setVenueId] = useState<string | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const { askLogout, logoutDialog } = useLogoutConfirm();
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const loadOverview = useCallback(async () => {
    try { setOverview(await adminService.overview()); setOverviewError(''); }
    catch (err) { setOverviewError(apiErrorMessage(err, 'Could not load the overview.')); }
    finally { setRefreshing(false); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loadOverview only sets state after its request resolves
    void loadOverview();
  }, [loadOverview, reloadKey]);
  useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);

  const ctx = useMemo<AdminCtx>(() => ({
    isSuper,
    currentUserId: user?.id,
    reloadKey,
    notify: (message, tone = 'success') => {
      setNotice({ message, tone });
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setNotice(null), 5000);
    },
    changed: () => setReloadKey((k) => k + 1),
    go: (next, status = '', search = '') => {
      setSection(next);
      setPreset((p) => ({ status, search, n: p.n + 1 }));
      setVenueId(null);
      setPersonId(null);
      scroll.current?.scrollTo({ y: 0, animated: false });
    },
    openVenue: (id) => { setPersonId(null); setVenueId(id); },
    openPerson: (id) => { setVenueId(null); setPersonId(id); },
  }), [isSuper, user?.id, reloadKey]);

  if (!user || !['ADMIN', 'SUPER_ADMIN'].includes(user.role)) return <Redirect href="/" />;

  const visible = SECTIONS.filter((s) => !s.superOnly || isSuper);
  const current = visible.find((s) => s.id === section) || visible[0];
  const badge: Partial<Record<AdminSection, number>> = {
    requests: overview?.attention.ownerRequests,
    payments: overview?.attention.refundsNeedingHelp,
    venues: overview?.attention.venuesWithoutSlots,
  };
  const status = preset.status;
  const search = preset.search;
  const key = `${current.id}-${preset.n}`;

  return (
    <AdminContext.Provider value={ctx}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
        <View style={styles.topBar}>
          <Image source={brandMark()} style={{ width: 52, height: 30 }} resizeMode="contain" accessibilityLabel="TurfArena" />
          <View style={{ flex: 1 }}>
            <Text style={type.eyebrow}>Platform control</Text>
            <Text style={type.small} numberOfLines={1}>{user.name} · {isSuper ? 'Super admin' : 'Staff admin'}</Text>
          </View>
          <IconButton icon={RefreshCw} label="Refresh" onPress={ctx.changed} bg={colors.surfaceHigh} />
          <IconButton icon={LogOut} label="Log out" onPress={askLogout} bg={colors.surfaceHigh} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabBar} contentContainerStyle={styles.tabs}>
          {visible.map((s) => (
            <Chip key={s.id} label={badge[s.id] ? `${s.label} · ${badge[s.id]}` : s.label} active={current.id === s.id} onPress={() => ctx.go(s.id)} />
          ))}
        </ScrollView>
        {notice ? <Alert message={notice.message} tone={notice.tone} style={styles.notice} /> : null}

        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); ctx.changed(); }} tintColor={colors.accent} />}
        >
          <Text style={[type.h1, { marginBottom: space.md }]}>{current.title}</Text>
          <View key={key}>
            {current.id === 'overview' ? <AdminOverview data={overview} error={overviewError} onRetry={ctx.changed} /> : null}
            {current.id === 'venues' ? <AdminVenues initialStatus={status} initialSearch={search} /> : null}
            {current.id === 'people' ? <AdminPeople initialStatus={status} initialSearch={search} /> : null}
            {current.id === 'bookings' ? <AdminBookings initialStatus={status} initialSearch={search} /> : null}
            {current.id === 'payments' ? <AdminPayments initialStatus={status} initialSearch={search} attentionCount={overview?.attention.refundsNeedingHelp || 0} /> : null}
            {current.id === 'offers' ? <AdminOffers /> : null}
            {current.id === 'requests' ? <AdminRequests initialStatus={status} waiting={overview?.attention.ownerRequests || 0} /> : null}
            {current.id === 'activity' ? <AdminActivity initialSearch={search} /> : null}
            {current.id === 'settings' ? <AdminSettings /> : null}
            {current.id === 'assistant' ? <AdminAssistant /> : null}
          </View>
        </ScrollView>

        {venueId ? <VenueSheet id={venueId} onClose={() => setVenueId(null)} /> : null}
        {personId ? <PersonSheet id={personId} onClose={() => setPersonId(null)} /> : null}
        {logoutDialog}
      </SafeAreaView>
    </AdminContext.Provider>
  );
}

const styles = createStyles(() => ({
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  // Never let the section chips shrink: a tall page below would squash them and slice the labels.
  // The bottom border gives scrolled content a clean edge to slide under.
  tabBar: { flexGrow: 0, flexShrink: 0, borderBottomWidth: 1, borderBottomColor: colors.border },
  tabs: { gap: space.sm, paddingHorizontal: space.lg, paddingTop: 2, paddingBottom: space.sm + 2 },
  notice: { marginHorizontal: space.lg, marginBottom: space.sm },
  scroll: { padding: space.lg, paddingBottom: 48 },
}));
