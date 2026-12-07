/**
 * The whole-app screens: "Back soon" (design/more-moments 27) when the server can't be reached
 * although the phone is online, "You're offline" (design/gate-and-account-moments 33) when the
 * phone has no connection, and "Gear up" (28) when this version is older than the oldest one
 * allowed. All open the next saved entry pass from the bookings kept on the phone, so players can
 * still get in. lib/appHealth decides which screen shows.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { Download, Lock, QrCode, RefreshCw, ServerOff, ShieldCheck, WifiOff } from 'lucide-react-native';
import { useAppSelector } from '../../store';
import { savedBookings } from '../../lib/appData';
import {
  APP_VERSION, STORE_NAME, STORE_URL, checkAppVersion, dismissServerDown, recheckServer, useAppHealth,
} from '../../lib/appHealth';
import { BookingDetailsSheet } from '../booking/BookingDetailsSheet';
import { passDetails } from '../booking/bookingActions';
import { InfoRow, MOMENT_TONES, MomentCard, MomentScreen, cardStyles, type MomentAction } from '../booking/moments/MomentScreen';
import { colors, space } from '../ui/theme';
import { formatDayLabel, formatTime } from '../../utils/format';
import { useTheme } from '../ui/useTheme';

const RETRY_SECONDS = 30;

/** The next game still to come that has a pass, from what is saved on the phone. */
const nextPass = (bookings: any[], now: number) => bookings
  .filter((b) => b.bookingStatus === 'CONFIRMED' && b.slot?.endTimeUTC && Date.parse(b.slot.endTimeUTC) > now)
  .sort((a, b) => Date.parse(a.slot.startTimeUTC) - Date.parse(b.slot.startTimeUTC))[0] ?? null;

export const AppHealthGate: React.FC = () => {
  useTheme();
  const health = useAppHealth();
  const user = useAppSelector((s) => s.auth.user);
  const [pass, setPass] = useState<any>(null);
  const [showPass, setShowPass] = useState(false);

  useEffect(() => { void checkAppVersion(); }, []);

  // Look up the saved pass when a screen opens.
  const blocked = health.kind !== 'ok';
  useEffect(() => {
    if (!blocked || !user?.id) return;
    let active = true;
    void savedBookings(user.id).then((bookings) => { if (active) setPass(nextPass(bookings, Date.now())); });
    return () => { active = false; };
  }, [blocked, user?.id]);

  const passSheet = (
    <BookingDetailsSheet visible={blocked && showPass && Boolean(pass)} onClose={() => setShowPass(false)} data={pass ? passDetails(pass) : null} />
  );
  const openPass: MomentAction[] = pass ? [{ label: health.kind === 'update' ? 'Open saved entry pass' : 'Open saved pass', icon: QrCode, onPress: () => setShowPass(true) }] : [];

  if (health.kind === 'down') return <><BackSoon secondary={openPass} hasPass={Boolean(pass)} />{passSheet}</>;
  if (health.kind === 'offline') return <><Offline pass={pass} onShowPass={() => setShowPass(true)} />{passSheet}</>;
  if (health.kind === 'update') return <><GearUp minVersion={health.minVersion} secondary={openPass} hasPass={Boolean(pass)} />{passSheet}</>;
  return null;
};

/** The server isn't answering: say it's on our side, retry on a timer, and keep passes usable. */
const BackSoon: React.FC<{ secondary: MomentAction[]; hasPass: boolean }> = ({ secondary, hasPass }) => {
  const [left, setLeft] = useState(RETRY_SECONDS);
  const [checking, setChecking] = useState(false);

  const retry = useCallback(async () => {
    setChecking(true);
    const back = await recheckServer();
    setChecking(false);
    if (!back) setLeft(RETRY_SECONDS);
  }, []);

  // Count down a second at a time; at zero, ask the server again.
  useEffect(() => {
    if (checking) return undefined;
    const tick = setTimeout(() => {
      if (left <= 1) void retry();
      else setLeft((n) => n - 1);
    }, 1000);
    return () => clearTimeout(tick);
  }, [left, checking, retry]);

  return (
    <MomentScreen
      tone="grey" icon={ServerOff} ghost="503"
      chip="Server unreachable · our side" title="Back soon"
      body="Our servers aren't responding. It's on our side: your bookings and payments are safe."
      status={{ text: checking ? 'Checking…' : 'Retrying…', dot: MOMENT_TONES.amber.fill }}
      onClose={dismissServerDown}
      primary={{ label: 'Try again', icon: RefreshCw, onPress: () => void retry(), loading: checking, loadingLabel: 'Checking…' }}
      secondary={secondary}
    >
      <MomentCard>
        <InfoRow icon={ShieldCheck} title="Your bookings are safe" text="Nothing booked or paid has changed." />
        {hasPass ? <InfoRow icon={QrCode} title="Entry passes still work" text="Your next pass is saved on this phone." /> : null}
        <View style={[cardStyles.infoRow, { alignItems: 'center' }]}>
          <RefreshCw size={18} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={cardStyles.infoTitle}>Retrying automatically</Text>
            <Text style={cardStyles.sub}>Next try in</Text>
          </View>
          <Text style={[cardStyles.bigNumber, { fontSize: 24, marginTop: 0 }]} accessibilityLabel={`${left} seconds`}>
            {checking ? '…' : `00:${String(Math.max(0, left)).padStart(2, '0')}`}
          </Text>
        </View>
      </MomentCard>
    </MomentScreen>
  );
};

/** How often "You're offline" checks for the connection by itself. */
const OFFLINE_CHECK_MS = 5000;

/** The phone has no connection: the saved pass still opens; booking and paying wait. Closes itself when back. */
const Offline: React.FC<{ pass: any; onShowPass: () => void }> = ({ pass, onShowPass }) => {
  const [checking, setChecking] = useState(false);

  const retry = useCallback(async () => {
    setChecking(true);
    await recheckServer();
    setChecking(false);
  }, []);

  // Look for the connection every few seconds; the screen closes itself when it's back.
  useEffect(() => {
    const timer = setInterval(() => { void recheckServer(); }, OFFLINE_CHECK_MS);
    return () => clearInterval(timer);
  }, []);

  const start = pass?.slot?.startTimeUTC;
  return (
    <MomentScreen
      tone="grey" icon={WifiOff} ghost="WIFI"
      chip="Offline · check Wi-Fi or data" title="You're offline"
      body={pass ? 'Your next entry pass still opens. Booking and paying need a connection.' : 'Booking and paying need a connection. Your bookings are safe.'}
      onClose={dismissServerDown}
      primary={{ label: 'Try again', icon: RefreshCw, onPress: () => void retry(), loading: checking, loadingLabel: 'Checking…' }}
      secondary={pass ? [{ label: 'Show entry pass', icon: QrCode, onPress: onShowPass }] : []}
    >
      <MomentCard>
        {pass ? (
          <View style={[cardStyles.infoRow, cardStyles.infoRowLine, { alignItems: 'center' }]}>
            <QrCode size={18} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={cardStyles.infoTitle}>Next entry pass is saved</Text>
              <Text style={cardStyles.sub}>{[pass.turf?.name, start ? `${formatDayLabel(start)} · ${formatTime(start)} IST` : ''].filter(Boolean).join(' · ')}</Text>
            </View>
            <View style={cardStyles.badge}><Text style={cardStyles.badgeText}>Ready</Text></View>
          </View>
        ) : null}
        <InfoRow icon={Lock} title="Booking and paying paused" text="They work again as soon as you're back." />
        <InfoRow icon={RefreshCw} title="We'll reconnect on our own" text="This screen closes when you're online." last />
      </MomentCard>
    </MomentScreen>
  );
};

/** This version is too old to use: update from the store. It can't be closed. */
const GearUp: React.FC<{ minVersion: string; secondary: MomentAction[]; hasPass: boolean }> = ({ minVersion, secondary, hasPass }) => (
  <MomentScreen
    tone="amber" icon={Download} ghost={minVersion || 'NEW'}
    chip={`Update required${minVersion ? ` · version ${minVersion}` : ''}`} title="Gear up"
    body="This version can't book or take payments any more. Updating only takes a minute."
    status={{ text: `You're on ${APP_VERSION}` }}
    primary={{ label: 'Update now', icon: Download, onPress: () => { void Linking.openURL(STORE_URL); } }}
    secondary={secondary}
  >
    <MomentCard>
      <InfoRow icon={ShieldCheck} title="Your bookings are safe" text="Everything you booked stays booked." />
      {hasPass ? <InfoRow icon={QrCode} title="Your entry pass still opens" text="Show it at the gate even before you update." last /> : null}
      <View style={[cardStyles.row, { paddingHorizontal: 18, paddingVertical: space.md, borderTopWidth: hasPass ? 1 : 0, borderTopColor: colors.border }]}>
        <Text style={[cardStyles.sub, { marginTop: 0 }]}>{minVersion ? `Version ${minVersion} or newer` : 'The latest version'}</Text>
        <Text style={[cardStyles.sub, { marginTop: 0 }]}>{STORE_NAME}</Text>
      </View>
    </MomentCard>
  </MomentScreen>
);
