import { useEffect, useState } from 'react';
import { offerService, type VenueOffer } from '../../services/offers';

/** The venue's live offers and the platform's, loaded once per venue ([] while loading or on error). */
export function useVenueOffers(turfId?: string) {
  const [offers, setOffers] = useState<VenueOffer[]>([]);
  useEffect(() => {
    if (!turfId) return undefined;
    let current = true;
    offerService.venueOffers(turfId)
      .then((list) => { if (current) setOffers(list); })
      .catch(() => { /* offers are extra: the screen works without them */ });
    return () => { current = false; };
  }, [turfId]);
  return offers;
}
