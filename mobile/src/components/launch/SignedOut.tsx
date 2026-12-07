/**
 * "Signed out" (design/gate-and-account-moments 40–41): the server ended this phone's session.
 * Says why (the password was changed elsewhere, or TurfArena support signed the account out),
 * that bookings are safe, and offers signing in again, or a password reset when the person didn't
 * change it. The root layout reports it (showSignedOut) and mounts SignedOutGate. The website shows
 * the same screen on its login page (client/src/pages/Login/SignedOutMoment.tsx).
 */
import React, { useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { ArrowRight, KeyRound, ShieldCheck } from 'lucide-react-native';
import { formatDayLabel, formatTime, todayIsoInIndia, toIsoDateKey } from '../../utils/format';
import { signedOutWords, type SessionEnded } from '../../utils/signedOut';
import { InfoRow, MomentCard, MomentScreen, cardStyles, type MomentAction } from '../booking/moments/MomentScreen';
import { colors, createStyles, fonts, space } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

let ended: SessionEnded | null = null;
const listeners = new Set<() => void>();
const set = (next: SessionEnded | null) => {
  ended = next;
  listeners.forEach((notify) => notify());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** The session ended: show why. */
export const showSignedOut = (info: SessionEnded) => set(info);

const when = (iso: string | null) => (iso
  ? `${toIsoDateKey(iso) === todayIsoInIndia() ? 'Today' : formatDayLabel(iso)}, ${formatTime(iso)} IST`
  : 'Just now');

export const SignedOutGate: React.FC = () => {
  useTheme();
  const info = useSyncExternalStore(subscribe, () => ended);
  if (!info) return null;
  const words = signedOutWords(info.reason);
  const close = () => set(null);
  const secondary: MomentAction[] = words.offerReset
    ? [{ label: words.offerReset, icon: KeyRound, onPress: () => { close(); router.push('/forgot-password'); } }]
    : [{ label: 'Not now', onPress: close }];

  return (
    <MomentScreen
      tone="grey" icon={words.byUs ? ShieldCheck : KeyRound} ghost={words.byUs ? 'SAFE' : 'LOCK'}
      chip={words.chip} title="Signed out"
      body={words.body}
      onClose={close}
      primary={{ label: 'Sign in again', icon: ArrowRight, onPress: () => { close(); router.push('/login'); } }}
      secondary={secondary}
    >
      <MomentCard>
        <View style={[cardStyles.pad, { gap: 8 }]}>
          <Text style={cardStyles.label}>What happened</Text>
          <Line label="Reason" value={words.reasonLine} />
          <Line label="Signed out" value="All other devices" />
          <Line label="When" value={when(info.endedAt)} />
        </View>
        <View style={styles.safe}>
          <InfoRow icon={ShieldCheck} title="Your bookings are safe" text="Games and payments haven't changed." last />
        </View>
      </MomentCard>
      {!words.byUs ? (
        <View style={styles.note}>
          <Text style={cardStyles.cardNote}>
            <Text style={{ fontFamily: fonts.bodyBold, color: colors.ink }}>{"Didn't change it? "}</Text>
            {'Tap “This wasn’t me” to set a new password with a code sent to your email.'}
          </Text>
        </View>
      ) : null}
    </MomentScreen>
  );
};

const Line: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={cardStyles.lineItem}>
    <Text style={cardStyles.sub}>{label}</Text>
    <Text style={[cardStyles.infoTitle, { flexShrink: 1, textAlign: 'right' }]}>{value}</Text>
  </View>
);

const styles = createStyles(() => ({
  safe: { borderTopWidth: 1, borderTopColor: colors.border },
  note: { marginTop: space.md, padding: 14, borderRadius: 10, borderLeftWidth: 3, borderLeftColor: colors.warning, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
}));
