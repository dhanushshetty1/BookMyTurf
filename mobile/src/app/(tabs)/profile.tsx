import React, { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Building2, KeyRound, LogIn, LogOut, Pencil, Ticket, Trash2, Trophy, UserPlus } from 'lucide-react-native';
import { Alert, Button, Display, Screen, SummaryStrip } from '../../components/ui';
import { AboutSection } from '../../components/profile/AboutSection';
import { ThemePicker } from '../../components/profile/ThemePicker';
import { NotificationsGroup } from '../../components/profile/NotificationsGroup';
import { AppVersionFooter, Group, IdentityCard, MenuRow } from '../../components/profile/ProfileParts';
import { showAccountMoment } from '../../components/launch/AccountMoments';
import { ChangePasswordSheet, DeleteAccountSheet, EditProfileSheet, type Profile } from '../../components/profile/AccountSheets';
import { colors, space, type, createStyles } from '../../components/ui/theme';
import { useTheme } from '../../components/ui/useTheme';
import { useSavedMatches } from '../../features/match-scoring';
import { authService } from '../../services';
import { bookingsResource, useResource } from '../../lib/appData';
import { loginSuccess, logout, useAppDispatch, useAppSelector } from '../../store';
import { splitBookings } from '../../utils/bookings';
import { useNow } from '../../utils/useNow';
import { useLogoutConfirm } from '../../components/auth/useLogoutConfirm';

/** Profile tab: the player's account, their game stats, settings, and About TurfArena at the end. */
export default function ProfileScreen() {
  useTheme();
  const user = useAppSelector((s) => s.auth.user);
  const router = useRouter();

  if (!user) {
    return (
      <Screen>
        <Text style={type.eyebrow}>Profile</Text>
        <Display size={32} style={{ marginTop: 4 }}>Your game, <Text style={{ color: colors.accent }}>your slots.</Text></Display>
        <Text style={[type.body, { marginTop: space.md }]}>Log in to book and pay for slots, keep your entry passes and track your games.</Text>
        <View style={styles.ctaRow}>
          <Button title="Log in" icon={LogIn} onPress={() => router.push('/login')} style={{ flex: 1 }} />
          <Button title="Sign up" icon={UserPlus} variant="secondary" onPress={() => router.push('/register')} style={{ flex: 1 }} />
        </View>
        <Group title="Appearance" plain><ThemePicker /></Group>
        <View style={{ marginTop: space.xxl }}><AboutSection /></View>
        <AppVersionFooter />
      </Screen>
    );
  }
  return <PlayerProfile />;
}

function PlayerProfile() {
  useTheme();
  const user = useAppSelector((s) => s.auth.user)!;
  const dispatch = useAppDispatch();
  const router = useRouter();
  const now = useNow();
  const [profile, setProfile] = useState<Profile>({ id: user.id, name: user.name, email: user.email });
  const bookingsState = useResource(bookingsResource(user.id));
  const bookings = useMemo(() => bookingsState.data?.bookings ?? [], [bookingsState.data]);
  const [sheet, setSheet] = useState<'edit' | 'password' | 'delete' | null>(null);
  const [notice, setNotice] = useState('');
  const savedMatches = useSavedMatches(user.id);
  const { askLogout, logoutDialog } = useLogoutConfirm();

  // Fresh profile and bookings each time the tab is shown; a failed load keeps what we have.
  useFocusEffect(useCallback(() => {
    let alive = true;
    authService.getProfile().then((p) => { if (alive) setProfile(p); }, () => undefined);
    void bookingsResource(user.id).ensureFresh();
    return () => { alive = false; };
  }, [user.id]));

  const serverPlayed = bookingsState.data?.played ?? 0;
  const stats = useMemo(() => {
    const { upcoming, past } = splitBookings(bookings, now);
    // The server counts every game played; the loaded list only has the latest ones.
    const playedHere = past.filter((b: any) => b.bookingStatus === 'CONFIRMED').length;
    return { played: Math.max(serverPlayed, playedHere), upcoming: upcoming.length };
  }, [bookings, now, serverPlayed]);

  const onSaved = (next: Profile) => {
    setProfile(next);
    setSheet(null);
    setNotice('Profile saved.');
    // The name is shown across the app (Home greeting, Bookings): keep the session in step.
    if (next.name !== user.name) dispatch(loginSuccess({ ...user, name: next.name }));
  };
  const onDeleted = () => {
    setSheet(null);
    dispatch(logout());
    router.replace('/');
    showAccountMoment({ kind: 'deleted' });
  };

  return (
    <Screen>
      {/* Who */}
      <IdentityCard profile={profile} onEdit={() => { setNotice(''); setSheet('edit'); }} />
      <Alert message={notice} tone="success" style={{ marginTop: space.md }} />

      {/* Games */}
      <SummaryStrip
        style={{ marginTop: space.md }}
        items={[
          { label: 'Played', value: stats.played },
          { label: 'Upcoming', value: stats.upcoming, accent: stats.upcoming > 0 },
          { label: 'Scored', value: savedMatches.length },
        ]}
      />

      <Group title="Your games">
        <MenuRow first icon={Ticket} label="My bookings" detail={stats.upcoming ? `${stats.upcoming} upcoming` : undefined} onPress={() => router.push('/account')} />
        <MenuRow icon={Trophy} label="Matches scored" detail={savedMatches.length ? String(savedMatches.length) : undefined} onPress={() => router.push('/account')} />
      </Group>

      <Group title="Account">
        <MenuRow first icon={Pencil} label="Edit profile" onPress={() => { setNotice(''); setSheet('edit'); }} />
        <MenuRow icon={KeyRound} label="Change password" onPress={() => { setNotice(''); setSheet('password'); }} />
        <MenuRow icon={Building2} label="List your turf" detail="For owners" onPress={() => router.push('/owner-apply')} />
      </Group>

      <NotificationsGroup />

      <Group title="Appearance" plain><ThemePicker /></Group>

      <Button title="Log out" icon={LogOut} variant="secondary" onPress={askLogout} style={{ marginTop: space.xl }} />

      <View style={{ marginTop: space.xxl }}><AboutSection /></View>

      <Group title="Danger zone">
        <MenuRow first icon={Trash2} label="Delete account" danger onPress={() => setSheet('delete')} />
      </Group>
      <AppVersionFooter />

      {sheet === 'edit' ? <EditProfileSheet profile={profile} onClose={() => setSheet(null)} onSaved={onSaved} /> : null}
      {sheet === 'password' ? <ChangePasswordSheet onClose={() => setSheet(null)} onChanged={() => { setSheet(null); showAccountMoment({ kind: 'password', via: 'change', at: new Date().toISOString() }); }} /> : null}
      {sheet === 'delete' ? <DeleteAccountSheet onClose={() => setSheet(null)} onDeleted={onDeleted} /> : null}
      {logoutDialog}
    </Screen>
  );
}

const styles = createStyles(() => ({
  ctaRow: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
}));
