import { useEffect, useState } from 'react';
import { offerService, type VenueOffer } from '../../services/offerService';

/** Where the venue page's offer list is, for the offer strip's link. */
export const VENUE_OFFERS_ID = 'venue-offers';

/** The venue's live offers and the platform's, loaded once per venue ([] while loading or on error). */
export function useVenueOffers(turfId?: string) {
  const [offers, setOffers] = useState<VenueOffer[]>([]);
  useEffect(() => {
    if (!turfId) return undefined;
    let current = true;
    offerService.venueOffers(turfId)
      .then((list) => { if (current) setOffers(list); })
      .catch(() => { /* offers are extra: the page works without them */ });
    return () => { current = false; };
  }, [turfId]);
  return offers;
}
