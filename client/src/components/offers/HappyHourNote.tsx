import { TicketPercent } from 'lucide-react';
import { happyHourNotes, type SlotOffer } from '../../services/offerService';
import styles from './Offers.module.css';

/**
 * Above a slot grid: what the day's happy hours give, said once ("Happy hour 3–10 pm · Rs 101 off
 * your booking"); the slots themselves carry a small mark. Nothing when no slot is covered.
 */
export default function HappyHourNote({ slots }: { slots: { offer?: SlotOffer | null }[] }) {
  const notes = happyHourNotes(slots);
  if (!notes.length) return null;
  return (
    <div className={styles.gridNotes}>
      {notes.map((note) => (
        <p key={note} className={styles.gridNote}>
          <TicketPercent size={16} aria-hidden="true" />
          <span>{note}</span>
        </p>
      ))}
    </div>
  );
}
