import { TicketPercent } from 'lucide-react';
import { offersForSport, type OfferHeadline } from '../../services/offerService';
import styles from './Offers.module.css';

/**
 * One quiet line about a venue's best offer on a venue card: "20% off · Mon–Fri 6–10 am +1 more".
 * Pass a sport to show only offers for that court. Nothing shows when there are none.
 */
export default function OfferTag({ offers, sport }: { offers?: OfferHeadline[]; sport?: string | null }) {
  const fitting = sport === undefined ? offers || [] : offersForSport(offers, sport);
  if (!fitting.length) return null;
  const more = fitting.length - 1;
  return (
    <span className={styles.tag} title={fitting.map((offer) => offer.text).join('\n')}>
      <TicketPercent size={14} aria-hidden="true" />
      <span className={styles.tagText}>{fitting[0].text}</span>
      {more > 0 && <span className={styles.tagMore}>+{more} more</span>}
    </span>
  );
}
