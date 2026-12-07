import { ChevronRight, TicketPercent } from 'lucide-react';
import type { VenueOffer } from '../../services/offerService';
import { VENUE_OFFERS_ID } from './useVenueOffers';
import styles from './Offers.module.css';

/** A compact line under the venue name: the best offer, and a link down to all of them. */
export default function OfferStrip({ offers }: { offers: VenueOffer[] }) {
  if (!offers.length) return null;
  const [top] = offers;
  const openAll = () => document.getElementById(VENUE_OFFERS_ID)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  return (
    <button type="button" className={styles.strip} onClick={openAll}>
      <TicketPercent size={16} aria-hidden="true" />
      <span className={styles.stripText}><strong>{top.headline}</strong>{top.title !== top.headline && <span> · {top.title}</span>}</span>
      <span className={styles.stripMore}>{offers.length > 1 ? `View all ${offers.length} offers` : 'Details'} <ChevronRight size={15} aria-hidden="true" /></span>
    </button>
  );
}
