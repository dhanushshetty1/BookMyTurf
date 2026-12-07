import { rupees } from '../../utils/money';
import styles from './Offers.module.css';

/**
 * A price after an offer: the price before struck through, then the price to pay
 * ("Rs 500 Rs 399"). Without a saving, just the price. The parent sets the size and colour.
 */
export default function OfferPrice({ before, after, className }: { before: number; after: number; className?: string }) {
  const saving = after < before;
  return (
    <span className={`${styles.offerPrice} ${className ?? ''}`}>
      {saving && <><span className={styles.srOnly}>Was </span><s className={styles.was}>{rupees(before)}</s><span className={styles.srOnly}>, now </span></>}
      <span className={styles.now}>{rupees(after)}</span>
    </span>
  );
}
