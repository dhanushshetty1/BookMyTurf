import { useEffect, useState } from 'react';
import { offerService, type CancelPreview } from '../services/offers';

/** Whether a booking can be cancelled now and how much would come back; null while loading or when none is open. Same as the website. */
export const useCancelPreview = (bookingId: string | null) => {
  const [state, setState] = useState<{ id: string; preview: CancelPreview | null }>({ id: '', preview: null });
  useEffect(() => {
    if (!bookingId) return undefined;
    let current = true;
    offerService.cancelPreview(bookingId)
      .then((preview) => { if (current) setState({ id: bookingId, preview }); })
      // Without a preview the dialog still works; the server applies the same rules on cancel.
      .catch(() => { if (current) setState({ id: bookingId, preview: null }); });
    return () => { current = false; };
  }, [bookingId]);
  return state.id === bookingId ? state.preview : null;
};
