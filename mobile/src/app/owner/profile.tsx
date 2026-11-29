import React, { useCallback, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { ArrowLeft, Building2, Clock, Edit2, KeyRound, LogOut, MapPin, Pencil, Phone, Share2, ShieldCheck } from 'lucide-react-native';
import { Alert, Button, Display, IconButton, Screen, SummaryStrip, TurfStatusBadge } from '../../components/ui';
import { ThemePicker } from '../../components/profile/ThemePicker';
import { ChangePasswordSheet, EditProfileSheet, type Profile } from '../../components/profile/AccountSheets';
import { AppVersionFooter, Group, IdentityCard, MenuRow } from '../../components/profile/ProfileParts';
import { TurfFormSheet } from '../../components/owner/TurfFormSheet';
import { colors, radius, space, type, createStyles } from '../../components/ui/theme';
import { useTheme } from '../../components/ui/useTheme';
import { authService, bookingService, turfService } from '../../services';
import { loginSuccess, logout, useAppDispatch, useAppSelector } from '../../store';
import { WEB_URL } from '../../lib/config';
import { formatTime, rupees } from '../../utils/format';

/** What players get when the owner shares their turf: a booking link when the website is configured. */
const shareTurf = (turf: any) => Share.share({
  title: turf.name,
  message: [
    `Book a slot at ${turf.name}${turf.location ? `, ${turf.location}` : ''} on TurfArena.`,
    WEB_URL ? `${WEB_URL}/turfs/${turf.id}` : null,
    turf.googleMapsUrl || null,
  ].filter(Boolean).join('\n'),
}).catch(() => undefined);

/** The owner's own profile: account, venue, the last 7 days at a glance, settings. */
export default function OwnerProfileScreen() {
  useTheme();
  const user = useAppSelector((s) => s.auth.user);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(user ? { id: user.id, name: user.name, email: user.email } : null);
  const [turf, setTurf] = useState<any>(null);
  const [week, setWeek] = useState<{ games: number; revenue: number } | null>(null);
  const [sheet, setSheet] = useState<'edit' | 'password' | 'turf' | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(() => {
    let alive = true;
    // Each part loads on its own; a failed one keeps what is on screen.
    authService.getProfile().then((p) => { if (alive) setProfile(p); }, () => undefined);
    turfService.getMyTurfs().then((turfs: any[]) => { if (alive) setTurf(turfs[0] || null); }, () => undefined);
    bookingService.getOwnerOverview().then((o) => { if (alive) setWeek(o.week); }, () => undefined);
    return () => { alive = false; };
  }, []);
  useFocusEffect(load);

  if (!user || user.role !== 'OWNER' || !profile) return <Redirect href="/" />;

  const onSaved = (next: Profile) => {
    setProfile(next);
    setSheet(null);
    setNotice('Profile saved.');
    if (next.name !== user.name) dispatch(loginSuccess({ ...user, name: next.name }));
  };
  const courts = turf?.courts?.length ?? 0;

  return (
    <Screen>
      <View style={styles.header}>
        <IconButton icon={ArrowLeft} label="Back" onPress={() => router.back()} bg={colors.surfaceHigh} />
        <View style={{ flex: 1 }}>
          <Text style={type.eyebrow}>Owner</Text>
          <Display size={28}>Profile</Display>
        </View>
      </View>

      <View style={{ marginTop: space.lg }}>
        <IdentityCard profile={profile} sinceLabel="Owner since" onEdit={() => { setNotice(''); setSheet('edit'); }} />
      </View>
      <Alert message={notice} tone="success" style={{ marginTop: space.md }} />

      <SummaryStrip
        style={{ marginTop: space.md }}
        items={[
          { label: 'Courts', value: courts },
          { label: 'Games (7 days)', value: week?.games ?? '–' },
          { label: 'Earned (7 days)', value: week ? rupees(week.revenue) : '–', accent: true },
        ]}
      />

      <Group title="Your venue" plain>
        {turf ? (
          <View style={styles.venue}>
            <View style={styles.venueTop}>
              <View style={styles.venueIcon}><Building2 size={20} color={colors.accent} /></View>
              <Text style={[type.h3, { flex: 1 }]} numberOfLines={2}>{turf.name}</Text>
              <TurfStatusBadge status={turf.status} />
            </View>
            <VenueLine icon={MapPin} text={turf.address || turf.location} />
            {turf.openingTime && turf.closingTime ? <VenueLine icon={Clock} text={`${formatTime(turf.openingTime)} – ${formatTime(turf.closingTime)}`} /> : null}
            {turf.contactNumber ? <VenueLine icon={Phone} text={turf.contactNumber} /> : null}
            <View style={styles.venueActions}>
              <Button title="Edit facility" icon={Edit2} small variant="secondary" onPress={() => setSheet('turf')} style={{ flex: 1 }} />
              <Button title="Share" icon={Share2} small onPress={() => void shareTurf(turf)} style={{ flex: 1 }} accessibilityLabel="Share your turf with players" />
            </View>
          </View>
        ) : (
          <View style={styles.venue}>
            <Text style={type.body}>You haven’t registered a turf yet.</Text>
            <Button title="Register turf" icon={Building2} small onPress={() => setSheet('turf')} style={{ marginTop: space.md }} />
          </View>
        )}
      </Group>

      <Group title="Account">
        <MenuRow first icon={Pencil} label="Edit profile" detail="Name and phone" onPress={() => { setNotice(''); setSheet('edit'); }} />
        <MenuRow icon={KeyRound} label="Change password" onPress={() => { setNotice(''); setSheet('password'); }} />
      </Group>

      <Group title="Appearance" plain><ThemePicker /></Group>

      <Button title="Log out" icon={LogOut} variant="secondary" onPress={() => dispatch(logout())} style={{ marginTop: space.xl }} />

      <View style={styles.closeNote}>
        <ShieldCheck size={16} color={colors.muted} />
        <Text style={[type.small, { flex: 1 }]}>
          Owner accounts are closed by the TurfArena team, so your players’ upcoming bookings are taken care of first.
        </Text>
      </View>
      <AppVersionFooter />

      {sheet === 'edit' ? <EditProfileSheet profile={profile} onClose={() => setSheet(null)} onSaved={onSaved} /> : null}
      {sheet === 'password' ? <ChangePasswordSheet onClose={() => setSheet(null)} onChanged={() => { setSheet(null); setNotice('Password changed. You’ve been signed out on your other devices.'); }} /> : null}
      {sheet === 'turf' ? <TurfFormSheet visible turf={turf} onClose={() => setSheet(null)} onSaved={load} /> : null}
    </Screen>
  );
}

function VenueLine({ icon: Icon, text }: { icon: typeof MapPin; text: string }) {
  useTheme();
  return (
    <View style={styles.venueLine}>
      <Icon size={14} color={colors.muted} />
      <Text style={[type.small, { flex: 1 }]} numberOfLines={2}>{text}</Text>
    </View>
  );
}

const styles = createStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  venue: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm },
  venueTop: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.xs },
  venueIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
  venueLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  venueActions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  closeNote: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginTop: space.xl, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surfaceHigh },
}));
