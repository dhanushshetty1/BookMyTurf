/**
 * "Signed out" (mobile/design/gate-and-account-moments 40–41), over the login page when the
 * server ended this browser's session: says why (the password was changed elsewhere, or TurfArena
 * support signed the account out), that bookings are safe, and offers signing in again or a
 * password reset. The app shows the same screen (mobile/src/components/launch/SignedOut.tsx).
 */
import { ArrowRight, KeyRound, ShieldCheck } from 'lucide-react';
import { MomentScreen, type MomentAction } from '../../components/booking/moments/MomentScreen';
import styles from '../../components/booking/moments/Moment.module.css';
import { formatDayLabel, toIsoDateKey } from '../../utils/formatDate';
import { formatTime } from '../../utils/formatTime';
import { signedOutWords, type SessionEnded } from '../../utils/signedOut';

const when = (iso: string | null) => (iso
  ? `${toIsoDateKey(iso) === toIsoDateKey(new Date()) ? 'Today' : formatDayLabel(iso)}, ${formatTime(iso)} IST`
  : 'Just now');

export default function SignedOutMoment({ ended, onClose, onReset }: { ended: SessionEnded; onClose: () => void; onReset: () => void }) {
  const words = signedOutWords(ended.reason);
  const secondary: MomentAction[] = words.offerReset
    ? [{ label: words.offerReset, icon: KeyRound, onClick: onReset }]
    : [];
  const lines: [string, string][] = [['Reason', words.reasonLine], ['Signed out', 'All other devices'], ['When', when(ended.endedAt)]];
  return (
    <MomentScreen
      tone="grey" icon={words.byUs ? ShieldCheck : KeyRound} ghost={words.byUs ? 'SAFE' : 'LOCK'}
      chip={words.chip} title="Signed out"
      body={words.body}
      onClose={onClose}
      primary={{ label: 'Sign in again', icon: ArrowRight, onClick: onClose }}
      secondary={secondary}
    >
      <div className={styles.card}>
        <div className={styles.pad} style={{ gap: 8 }}>
          <span className={styles.label}>What happened</span>
          {lines.map(([label, value]) => <div key={label} className={styles.lineItem}><span>{label}</span><strong>{value}</strong></div>)}
        </div>
        <div className={styles.infoRow} style={{ borderTop: '1px solid var(--line)' }}>
          <ShieldCheck size={18} aria-hidden="true" />
          <div><strong>Your bookings are safe</strong><span>Games and payments haven't changed.</span></div>
        </div>
      </div>
      {!words.byUs && (
        <p className={styles.notice}><strong>Didn't change it?</strong> Choose “This wasn’t me” to set a new password with a code sent to your email.</p>
      )}
    </MomentScreen>
  );
}
