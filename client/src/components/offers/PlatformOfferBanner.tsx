import { useEffect, useState } from 'react';
import { Copy, TicketPercent } from 'lucide-react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { offerService, type VenueOffer } from '../../services/offerService';
import { useCopy } from './useCopy';
import styles from './Offers.module.css';

/**
 * One slim card for the platform's offer at every venue ("Rs 101 off your first booking"). Signed in,
 * only offers the player can still get. Nothing shows when there are none.
 */
export default function PlatformOfferBanner({ className }: { className?: string }) {
  const isAuthenticated = useSelector((state: RootState) => state.auth.isAuthenticated);
  const [offers, setOffers] = useState<VenueOffer[]>([]);
  const { copied, copy } = useCopy();

  useEffect(() => {
    let current = true;
    offerService.platformOffers()
      .then((list) => { if (current) setOffers(list); })
      .catch(() => { if (current) setOffers([]); /* offers are extra: the page works without them */ });
    return () => { current = false; };
  }, [isAuthenticated]);

  const offer = offers[0];
  if (!offer) return null;

  return (
    <aside className={`${styles.banner} ${className || ''}`} aria-label="Offer">
      <span className={styles.bannerIcon}><TicketPercent size={20} aria-hidden="true" /></span>
      <span className={styles.bannerText}>
        <strong>{offer.title}</strong>
        <span>{offer.summary}{offer.code ? '' : ' · applied at checkout'}</span>
      </span>
      {offer.code ? (
        <button type="button" className={styles.copy} onClick={() => void copy(offer.code!)} aria-label={`Copy code ${offer.code}`}>
          {offer.code} <Copy size={13} aria-hidden="true" /> {copied === offer.code ? <em>Copied</em> : null}
        </button>
      ) : offers.length > 1 ? (
        <span className={styles.tagMore}>+{offers.length - 1} more</span>
      ) : null}
    </aside>
  );
}
