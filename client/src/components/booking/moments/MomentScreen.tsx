/**
 * A full-screen "moment" (mobile/design/payment-moments): a status colour that paints the tape
 * along the top, a slanted emblem, a chip and the full stop after a big headline; a short line,
 * a card, and the actions pinned to the bottom. Payment results, check-in, reschedules,
 * call-offs and refunds all use it. The app has the same frame
 * (mobile/src/components/booking/moments/MomentScreen.tsx).
 */
import React, { useEffect, useRef } from 'react';
import { Check, X, type LucideIcon } from 'lucide-react';
import type { TrackStep } from '../../../utils/bookingMoments';
import styles from './Moment.module.css';

export type MomentTone = 'volt' | 'red' | 'amber' | 'orange' | 'grey' | 'cyan';
export type MomentAction = { label: string; icon?: LucideIcon; onClick: () => void; busy?: boolean; busyLabel?: string };

interface MomentScreenProps {
  tone: MomentTone;
  icon: LucideIcon;
  /** The big outlined word behind the emblem. */
  ghost: string;
  chip: string;
  /** The headline, without its full stop. */
  title: string;
  body?: string;
  /**
   * Paint the whole top in the status colour, for a result read at arm's length (the gate scans,
   * mobile/design/gate-and-account-moments 29–32).
   */
  flood?: boolean;
  /** Leave out for a screen that can't be closed: no close button, Escape does nothing. */
  onClose?: () => void;
  /** A small tag beside the wordmark ("OWNER"). */
  badge?: string;
  /** A line at the top right instead of the close button ("Retrying…"). */
  status?: { text: string; dot?: boolean };
  primary: MomentAction;
  secondary?: MomentAction[];
  /** A line under the card ("copied"), announced politely. */
  notice?: string;
  /** The card under the words. */
  children?: React.ReactNode;
}

export const MomentScreen: React.FC<MomentScreenProps> = ({ tone, icon: Icon, ghost, chip, title, body, flood = false, onClose, badge, status, primary, secondary = [], notice, children }) => {
  const primaryRef = useRef<HTMLButtonElement>(null);
  // Escape closes it; read through a ref so a new onClose each render doesn't refocus the screen.
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    primaryRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current?.(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
      previousFocus?.focus();
    };
  }, []);

  const PrimaryIcon = primary.icon;
  // Ghost word, emblem, chip and the headline: in the scroll, or on the colour band when flooded.
  const hero = (
    <div className={styles.hero}>
      <span className={styles.ghost} aria-hidden="true">{ghost}</span>
      <div className={styles.emblem} aria-hidden="true"><span><Icon size={40} strokeWidth={2.6} /></span></div>
      <span className={styles.chip}><i aria-hidden="true" />{chip}</span>
      <h1 id="moment-title" className={styles.headline}>{title}<span className={styles.stop}>.</span></h1>
    </div>
  );
  return (
    <div className={`${styles.overlay} ${styles[tone]}${flood ? ` ${styles.flood}` : ''}`} role="dialog" aria-modal="true" aria-labelledby="moment-title" aria-describedby={body ? 'moment-body' : undefined}>
      <div className={styles.screen}>
        <div className={flood ? styles.floodTop : styles.plainTop}>
          <div className={styles.tape} aria-hidden="true" />
          <header className={styles.header}>
            <span className={styles.brand}><span className={styles.brandMark} aria-hidden="true" />TURF ARENA{badge && <span className={styles.badge}>{badge}</span>}</span>
            {status ? (
              <span className={styles.status} role="status">{status.dot && <i aria-hidden="true" />}{status.text}</span>
            ) : onClose ? <button type="button" className={styles.close} onClick={onClose} aria-label="Close"><X size={20} /></button> : null}
          </header>
          {flood && hero}
        </div>

        <div className={styles.scroll}>
          {flood ? body && <p id="moment-body" className={styles.body}>{body}</p> : hero}
          {!flood && body && <p id="moment-body" className={styles.body}>{body}</p>}
          {children && <div className={styles.cardWrap}>{children}</div>}
          {notice && <p className={styles.notice} role="status">{notice}</p>}
        </div>

        <footer className={styles.footer}>
          <button ref={primaryRef} type="button" className={styles.cta} onClick={primary.onClick} disabled={primary.busy} aria-busy={primary.busy}>
            {primary.busy ? primary.busyLabel || 'One moment…' : primary.label}
            {PrimaryIcon && !primary.busy && <PrimaryIcon size={20} strokeWidth={2.6} />}
          </button>
          {secondary.length > 0 && (
            <div className={styles.secondaryRow}>
              {secondary.map(({ label, icon: SecondaryIcon, onClick }) => (
                <button key={label} type="button" className={styles.secondary} onClick={onClick}>
                  {SecondaryIcon && <SecondaryIcon size={16} />}{label}
                </button>
              ))}
            </div>
          )}
        </footer>
      </div>
    </div>
  );
};

/** Three slanted bars with words under them; the first `done` are in the status colour. */
export const Steps: React.FC<{ steps: string[]; done: number }> = ({ steps, done }) => (
  <ol className={styles.steps}>
    {steps.map((step, index) => (
      <li key={step} className={index < done ? styles.stepDone : ''}><i aria-hidden="true" />{step}</li>
    ))}
  </ol>
);

/** A step list down the card (refund tracking): done steps ticked, the current one ringed. */
export const Timeline: React.FC<{ steps: TrackStep[] }> = ({ steps }) => (
  <ol className={styles.track}>
    {steps.map((step) => (
      <li key={step.label} className={styles[`track_${step.state}`]}>
        <i aria-hidden="true">{step.state === 'done' && <Check size={12} strokeWidth={3.5} />}</i>
        <div>
          <strong>{step.label}<span className={styles.srOnly}>{step.state === 'done' ? ', done' : step.state === 'now' ? ', now' : ''}</span></strong>
          <span>{step.detail}</span>
        </div>
      </li>
    ))}
  </ol>
);
