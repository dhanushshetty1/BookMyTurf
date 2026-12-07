/**
 * "All set" (mobile/design/gate-and-account-moments, round 5) on the browser that changed its
 * password: in the owner's Profile, or with an emailed code (Forgot password, which then moves on
 * to the home page). Screens report it (showPasswordChanged) and App mounts AccountMomentGate. The
 * app shows the same screen (mobile/src/components/launch/AccountMoments.tsx), plus "Goodbye" after
 * deleting an account, which only the app offers.
 */
import { useSyncExternalStore } from 'react';
import { ShieldCheck } from 'lucide-react';
import { MomentScreen } from '../booking/moments/MomentScreen';
import styles from '../booking/moments/Moment.module.css';
import { formatDayLabel, toIsoDateKey } from '../../utils/formatDate';
import { formatTime } from '../../utils/formatTime';
import { passwordChangedWords, type PasswordVia } from '../../utils/accountMoments';

type Changed = { via: PasswordVia; at: string };

let showing: Changed | null = null;
const listeners = new Set<() => void>();
const set = (next: Changed | null) => {
  showing = next;
  listeners.forEach((notify) => notify());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

// eslint-disable-next-line react-refresh/only-export-components -- the screens' way to open it
export const showPasswordChanged = (via: PasswordVia) => set({ via, at: new Date().toISOString() });

const when = (iso: string) => `${toIsoDateKey(iso) === toIsoDateKey(new Date()) ? 'Today' : formatDayLabel(iso)}, ${formatTime(iso)} IST`;

export default function AccountMomentGate() {
  const changed = useSyncExternalStore(subscribe, () => showing);
  if (!changed) return null;
  const close = () => set(null);
  const words = passwordChangedWords(changed.via);
  const lines: [string, string][] = [['This device', 'Signed in'], ['Other devices', 'Signed out'], ['When', when(changed.at)]];
  return (
    <MomentScreen
      tone="volt" icon={ShieldCheck} ghost="SAFE"
      chip={words.chip} title="All set"
      body={words.body}
      onClose={close}
      primary={{ label: 'Done', onClick: close }}
    >
      <div className={styles.card}>
        <div className={styles.pad} style={{ gap: 8 }}>
          <span className={styles.label}>What changed</span>
          {lines.map(([label, value]) => <div key={label} className={styles.lineItem}><span>{label}</span><strong>{value}</strong></div>)}
        </div>
        <div className={styles.infoRow} style={{ borderTop: '1px solid var(--line)' }}>
          <ShieldCheck size={18} aria-hidden="true" />
          <div><strong>Your bookings are safe</strong><span>Games and payments haven't changed.</span></div>
        </div>
      </div>
    </MomentScreen>
  );
}
