import { Copy, TicketPercent } from 'lucide-react';
import type { VenueOffer } from '../../services/offerService';
import { useCopy } from './useCopy';
import { VENUE_OFFERS_ID } from './useVenueOffers';
import styles from './Offers.module.css';

/** The venue's offers (and the platform's), on the venue page. Nothing shows when there are none. */
export default function VenueOffers({ offers }: { offers: VenueOffer[] }) {
  const { copied, copy } = useCopy();
  if (!offers.length) return null;

  return (
    <section className={styles.venue} id={VENUE_OFFERS_ID} aria-label="Offers">
      <h2><TicketPercent size={18} aria-hidden="true" /> Offers for you</h2>
      <ul>
        {offers.map((offer) => (
          <li key={offer.id}>
            <span className={styles.offerKind}>{offer.fromPlatform ? 'TurfArena offer' : 'Venue offer'}</span>
            <strong>{offer.title}</strong>
            <span>{offer.summary}</span>
            {offer.conditions.length > 0 && <small>{offer.conditions.join(' · ')}</small>}
            {offer.code ? (
              <button type="button" className={styles.copy} onClick={() => void copy(offer.code!)} aria-label={`Copy code ${offer.code}`}>
                {offer.code} <Copy size={13} aria-hidden="true" /> {copied === offer.code ? <em>Copied</em> : null}
              </button>
            ) : <small className={styles.auto}>Applied automatically at checkout</small>}
          </li>
        ))}
      </ul>
      <p className={styles.small}>One offer per booking: the one that saves you most is applied for you.</p>
    </section>
  );
}
