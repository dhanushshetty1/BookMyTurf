import { TicketPercent } from 'lucide-react';
import { rupees } from '../../utils/money';
import styles from './Offers.module.css';

/** "You saved Rs 200 · Weekday mornings" under a booking's amount. Nothing when there was no offer. */
export default function SavedLine({ amount, title, className }: { amount?: number | null; title?: string | null; className?: string }) {
  if (!amount || amount <= 0) return null;
  return (
    <p className={`${styles.saved} ${className || ''}`}>
      <TicketPercent size={14} aria-hidden="true" />
      <span>You saved <strong>{rupees(amount)}</strong>{title ? <> · {title}</> : null}</span>
    </p>
  );
}
