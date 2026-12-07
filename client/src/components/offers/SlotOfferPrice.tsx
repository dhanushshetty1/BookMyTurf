import { TicketPercent } from 'lucide-react';
import type { SlotOffer } from '../../services/offerService';
import { rupees } from '../../utils/money';
import OfferPrice from './OfferPrice';
import styles from './Offers.module.css';

/**
 * Inside a slot: a small offer mark and, when the discount is per slot, the price struck through
 * with the price after it. The terms are said once above the grid (HappyHourNote). `amount` is the
 * slot's price, shown beside the mark when the discount is for the whole booking (rows that show
 * prices pass it; grid tiles do not). The checkout price is the final word.
 */
export default function SlotOfferPrice({ offer, bookingType, amount }: { offer?: SlotOffer | null; bookingType: 'FULL' | 'HALF'; amount?: number | null }) {
  if (!offer) return null;
  const price = bookingType === 'HALF' ? offer.HALF : offer.FULL;
  return (
    <span className={styles.slotOffer}>
      <TicketPercent size={13} aria-hidden="true" className={styles.slotMark} />
      <span className={styles.srOnly}>{offer.label}: </span>
      {price?.after != null
        ? <OfferPrice before={price.before} after={price.after} />
        : amount != null ? <span className={styles.now}>{rupees(amount)}</span> : null}
    </span>
  );
}
