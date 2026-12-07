/**
 * Account moments: "All set" on the device that changed its password (in Profile, or with an
 * emailed code), and "Goodbye" after a player deletes their account. Both outlive the screen that
 * started them (Forgot password closes, Profile goes away on deletion), so screens report them
 * (showAccountMoment) and the root layout mounts AccountMomentGate, like "Signed out". The website
 * shows the same screens (client/src/components/account/AccountMoments.tsx); it has no delete
 * account, so no "Goodbye".
 */
import React, { useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { Hand, ShieldCheck } from 'lucide-react-native';
import { formatDayLabel, formatTime, todayIsoInIndia, toIsoDateKey } from '../../utils/format';
import { passwordChangedWords, type PasswordVia } from '../../utils/accountMoments';
import { InfoRow, MomentCard, MomentScreen, cardStyles } from '../booking/moments/MomentScreen';
import { colors, createStyles, fonts, space } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

export type AccountMoment = { kind: 'password'; via: PasswordVia; at: string } | { kind: 'deleted' };

let showing: AccountMoment | null = null;
const listeners = new Set<() => void>();
const set = (next: AccountMoment | null) => {
  showing = next;
  listeners.forEach((notify) => notify());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const showAccountMoment = (moment: AccountMoment) => set(moment);

const when = (iso: string) => `${toIsoDateKey(iso) === todayIsoInIndia() ? 'Today' : formatDayLabel(iso)}, ${formatTime(iso)} IST`;

export const AccountMomentGate: React.FC = () => {
  useTheme();
  const moment = useSyncExternalStore(subscribe, () => showing);
  if (!moment) return null;
  const close = () => set(null);

  if (moment.kind === 'deleted') {
    return (
      <MomentScreen
        tone="grey" icon={Hand} ghost="BYE"
        chip="Account deleted" title="Goodbye"
        body="Your TurfArena account is deleted and this phone is signed out. Thanks for playing with us."
        onClose={close}
        primary={{ label: 'Done', onPress: close }}
      >
        <MomentCard>
          <View style={[cardStyles.pad, { gap: 8 }]}>
            <Text style={cardStyles.label}>What happened</Text>
            <Line label="Name, email and phone" value="Removed" />
            <Line label="Past bookings" value="Kept by venues, without your details" />
            <Line label="Signed in" value="Nowhere" />
          </View>
        </MomentCard>
        <View style={styles.note}>
          <Text style={cardStyles.cardNote}>
            <Text style={{ fontFamily: fonts.bodyBold, color: colors.ink }}>Want to play again? </Text>
            You can sign up any time, with the same email or phone.
          </Text>
        </View>
      </MomentScreen>
    );
  }

  const words = passwordChangedWords(moment.via);
  return (
    <MomentScreen
      tone="volt" icon={ShieldCheck} ghost="SAFE"
      chip={words.chip} title="All set"
      body={words.body}
      onClose={close}
      primary={{ label: 'Done', onPress: close }}
    >
      <MomentCard>
        <View style={[cardStyles.pad, { gap: 8 }]}>
          <Text style={cardStyles.label}>What changed</Text>
          <Line label="This device" value="Signed in" />
          <Line label="Other devices" value="Signed out" />
          <Line label="When" value={when(moment.at)} />
        </View>
        <View style={styles.safe}>
          <InfoRow icon={ShieldCheck} title="Your bookings are safe" text="Games and payments haven't changed." last />
        </View>
      </MomentCard>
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
  note: { marginTop: space.md, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
}));
