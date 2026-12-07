/**
 * The gate scan results (mobile/design/gate-and-account-moments 29–32): "Checked in" (volt),
 * "Already in" (amber), "Too early" (grey) and "Not valid" (red), with the top in the status colour
 * so the answer reads from arm's length. On the website the code is typed, so the main button is
 * "Check next" (back to the code box). The app shows the same screens
 * (mobile/src/components/owner/GateScanMoment.tsx).
 */
import React from 'react';
import { Ban, Check, Clock, DoorOpen, LifeBuoy, Repeat2, ScanLine, Search, Undo2 } from 'lucide-react';
import { MomentScreen, type MomentAction } from '../../../../components/booking/moments/MomentScreen';
import styles from '../../../../components/booking/moments/Moment.module.css';
import { formatTime } from '../../../../utils/formatTime';
import { gateAgo, gateCourts, gateReason, gateState, gateTimes, gateWait, type GateScan } from '../../../../utils/gateScan';

interface GateScanMomentProps {
  scan: GateScan;
  now: number;
  busy: 'undo' | 'early' | null;
  onClose: () => void;
  onNext: () => void;
  onUndo: () => void;
  onAllowEarly: () => void;
  /** Opens Bookings searched for this code. */
  onFind: (code: string) => void;
  onHelp: () => void;
}

const Fact: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div><span className={styles.label}>{label}</span><strong>{value}</strong></div>
);

export const GateScanMoment: React.FC<GateScanMomentProps> = ({ scan, now, busy, onClose, onNext, onUndo, onAllowEarly, onFind, onHelp }) => {
  const state = gateState(scan);
  const next: MomentAction = { label: 'Check next', icon: ScanLine, onClick: onNext };
  const code = scan.pass?.code || scan.refusal?.details.code || '';
  const find: MomentAction = { label: 'View booking', icon: Search, onClick: () => onFind(code) };

  if (scan.pass) {
    const pass = scan.pass;
    const again = state === 'again';
    return (
      <MomentScreen
        flood tone={again ? 'amber' : 'volt'} icon={again ? Repeat2 : Check} ghost={again ? 'AGAIN' : 'GO'} badge="OWNER"
        chip={again ? 'Pass already used today' : 'Valid pass · let them in'}
        title={again ? 'Already in' : 'Checked in'}
        onClose={onClose}
        primary={next}
        secondary={again
          ? [{ label: 'Let them in', icon: DoorOpen, onClick: onClose }, find]
          : [{ label: busy === 'undo' ? 'Undoing…' : 'Undo check-in', icon: Undo2, onClick: onUndo }, find]}
      >
        <div className={styles.card}>
          <div className={styles.pad}>
            {again ? (
              <div className={styles.row}>
                <div><span className={styles.label}>First checked in</span><span className={`${styles.gateTime} ${styles.toneText}`}>{formatTime(pass.checkedInAt)}</span></div>
                <span className={styles.gateAside}>IST · {gateAgo(pass.checkedInAt, now)}</span>
              </div>
            ) : (
              <div><span className={styles.label}>Player</span><span className={styles.gateName}>{pass.name}</span></div>
            )}
            <div className={styles.gatePair}>
              {again && <Fact label="Player" value={pass.name} />}
              <Fact label="Court" value={gateCourts(pass.courts, pass.bookingType)} />
              <Fact label="Time · IST" value={gateTimes(pass.startTimeUTC, pass.endTimeUTC)} />
            </div>
          </div>
          <div className={styles.gateFoot}>
            <span>Pass {pass.code}</span>
            <span>{again ? 'Checked again' : `Checked in ${formatTime(pass.checkedInAt)}`}</span>
          </div>
        </div>
      </MomentScreen>
    );
  }

  const refusal = scan.refusal;
  const d = refusal.details;

  if (state === 'early') {
    return (
      <MomentScreen
        flood tone="grey" icon={Clock} ghost="WAIT" badge="OWNER"
        chip="Booking found · not open yet" title="Too early"
        onClose={onClose}
        primary={next}
        secondary={[
          ...(d.canAllowEarly ? [{ label: busy === 'early' ? 'Letting in…' : 'Allow early entry', icon: DoorOpen, onClick: onAllowEarly }] : []),
          find,
        ]}
      >
        <div className={styles.card}>
          <div className={styles.pad}>
            <div className={styles.row}>
              <div><span className={styles.label}>Check-in opens at</span><span className={styles.gateTime}>{d.opensAt ? formatTime(d.opensAt) : ''}</span></div>
              <span className={styles.gateAside}><strong>IST</strong>{gateWait(d.opensAt, now)}</span>
            </div>
            <div className={`${styles.gatePair} ${styles.divided}`}>
              <Fact label="Player" value={d.name || 'Player'} />
              <Fact label="Game" value={`${gateCourts(d.courts, d.bookingType)} · ${d.startTimeUTC ? formatTime(d.startTimeUTC) : ''}`} />
            </div>
          </div>
        </div>
      </MomentScreen>
    );
  }

  const reason = gateReason(refusal);
  return (
    <MomentScreen
      flood tone="red" icon={Ban} ghost="STOP" badge="OWNER"
      chip="Do not allow entry" title="Not valid"
      onClose={onClose}
      primary={next}
      secondary={[{ label: 'Find booking', icon: Search, onClick: () => onFind(code) }, { label: 'Get help', icon: LifeBuoy, onClick: onHelp }]}
    >
      <div className={styles.card}>
        <div className={styles.pad}>
          <div>
            <span className={styles.label}>Reason</span>
            <span className={styles.gateReason}>{reason.title}</span>
            <span className={styles.cardSub}>{reason.line}</span>
          </div>
          <div className={`${styles.gatePair} ${styles.divided}`}>
            <Fact label="Code" value={code || '—'} />
            {d.name && <Fact label="Player" value={d.name} />}
          </div>
        </div>
      </div>
    </MomentScreen>
  );
};
