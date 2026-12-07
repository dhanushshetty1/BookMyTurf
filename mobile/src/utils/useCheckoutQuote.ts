import { useEffect, useState } from 'react';
import { offerService, type Quote } from '../services/offers';
import type { BookingOrderItem } from '../services';
import { apiErrorMessage } from '../services/api';

const WAIT_MS = 350;

/**
 * The price of the cart from the server, with the best offer applied (and the applied code, if
 * any). Asks again a moment after the cart or code changes; answers to older carts are ignored.
 * Signed-out players get no quote (offers need an account). Same as the website's useCheckoutQuote.
 */
export const useCheckoutQuote = (turfId: string | undefined, items: BookingOrderItem[], code: string, enabled: boolean) => {
  const [state, setState] = useState<{ key: string; quote: Quote | null; error: string }>({ key: '', quote: null, error: '' });
  const key = enabled && turfId && items.length ? JSON.stringify([turfId, items, code]) : '';

  useEffect(() => {
    if (!key) return undefined;
    let current = true;
    const timer = setTimeout(() => {
      const [id, cart, typed] = JSON.parse(key) as [string, BookingOrderItem[], string];
      offerService.quote({ turfId: id, items: cart, ...(typed ? { code: typed } : {}) })
        .then((quote) => { if (current) setState({ key, quote, error: '' }); })
        .catch((err) => { if (current) setState({ key, quote: null, error: apiErrorMessage(err, 'Could not check offers right now.') }); });
    }, WAIT_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [key]);

  const fresh = state.key === key;
  return {
    quote: key && fresh ? state.quote : null,
    // While the cart changes, the last answer is kept on screen (marked as updating).
    lastQuote: key ? state.quote : null,
    loading: Boolean(key) && !fresh,
    error: key && fresh ? state.error : '',
  };
};
