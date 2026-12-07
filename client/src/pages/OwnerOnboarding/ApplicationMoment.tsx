/**
 * A venue owner's application (mobile/design/gate-and-account-moments 37–39): "In review" (amber)
 * after applying, "You're in" (volt) once approved, with the steps left to go live, and "Not this
 * time" (orange) with what to fix and a way to apply again. The app shows the same screens
 * (mobile/src/components/owner/ApplicationMoment.tsx).
 */
import { Check, FileText, Pencil } from 'lucide-react';
import { MomentScreen, Timeline, type MomentAction } from '../../components/booking/moments/MomentScreen';
import momentStyles from '../../components/booking/moments/Moment.module.css';
import { formatDayLabel, toIsoDateKey } from '../../utils/formatDate';
import { formatTime } from '../../utils/formatTime';
import { applicationRef, applicationSteps, fixList, type OwnerApplicationView } from '../../utils/ownerApplication';
import styles from './ApplicationMoment.module.css';

/** "Today, 9:20 AM IST" or "Tue, 24 Nov, 9:20 AM IST". */
const when = (iso: string) => `${toIsoDateKey(iso) === toIsoDateKey(new Date()) ? 'Today' : formatDayLabel(iso)}, ${formatTime(iso)} IST`;

interface ApplicationMomentProps {
  application: Pick<OwnerApplicationView, 'id' | 'turfName' | 'turfLocation' | 'email' | 'status' | 'reviewNote' | 'createdAt' | 'updatedAt' | 'invitedAt' | 'completedAt'>;
  onClose: () => void;
  primary: MomentAction;
  secondary?: MomentAction[];
}

export default function ApplicationMoment({ application: app, onClose, primary, secondary = [] }: ApplicationMomentProps) {
  const ref = applicationRef(app.id);

  if (app.status === 'REJECTED') {
    const fixes = fixList(app.reviewNote);
    return (
      <MomentScreen
        tone="orange" icon={Pencil} ghost="FIX" badge="OWNER"
        chip="Not approved · reapply any time" title="Not this time"
        body={`We couldn't approve ${app.turfName} yet.${fixes.length ? ' Fix the points below and apply again.' : ' Check your details and apply again.'}`}
        onClose={onClose}
        primary={primary}
        secondary={secondary}
      >
        <div className={momentStyles.card}>
          <div className={momentStyles.pad}>
            <div className={momentStyles.row}>
              <span className={momentStyles.label}>What to fix</span>
              {fixes.length > 0 && <span className={styles.count}>{fixes.length === 1 ? '1 item' : `${fixes.length} items`}</span>}
            </div>
            {fixes.length ? (
              <ol className={styles.fixes}>{fixes.map((fix, i) => <li key={fix}><i aria-hidden="true">{i + 1}</i>{fix}</li>)}</ol>
            ) : (
              <p className={momentStyles.cardNote}>Make sure the venue name, location and your phone number are right, and add anything that helps us check the venue.</p>
            )}
          </div>
          <div className={styles.foot}>Ref {ref} · Reviewed {when(app.updatedAt)}</div>
        </div>
      </MomentScreen>
    );
  }

  const review = app.status === 'PENDING';
  return (
    <MomentScreen
      tone={review ? 'amber' : 'volt'} icon={review ? FileText : Check} ghost={review ? 'REVIEW' : 'YES'} badge="OWNER"
      chip={review ? 'Application received' : 'Application approved'}
      title={review ? 'In review' : "You're in"}
      body={review
        ? `Thanks for applying to list ${app.turfName}. Our team checks every venue before it goes live.`
        : app.status === 'COMPLETED'
          ? `${app.turfName} is approved and your owner account is ready. Add courts and slots to go live.`
          : `${app.turfName} is approved. Create your owner account, then add courts and slots to go live.`}
      onClose={onClose}
      primary={primary}
      secondary={secondary}
    >
      <div className={momentStyles.card}>
        <div className={`${momentStyles.pad} ${styles.venueHead}`}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className={momentStyles.label}>Venue</span>
            <strong className={momentStyles.cardTitle}>{app.turfName}</strong>
            <span className={momentStyles.cardSub}>{app.turfLocation}</span>
          </div>
          <span className={styles.ref}>{ref}</span>
        </div>
        <Timeline steps={applicationSteps(app, when)} />
      </div>
    </MomentScreen>
  );
}
