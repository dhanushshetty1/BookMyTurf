import type { CancelPreview } from '../services/bookingService';
import { rupees } from './money';

/**
 * What a player is told before cancelling: how much comes back. Same wording as the mobile app.
 * Null while unknown (then nothing extra is shown).
 */
export const refundLine = (preview: CancelPreview | null) => {
  if (!preview) return null;
  if (!preview.canCancel) return preview.reason;
  if (!preview.paid) return null;
  if (preview.refundPercent >= 100) return `You get your full ${rupees(preview.paid)} back.`;
  if (preview.refundPercent > 0) return `You get ${rupees(preview.refundAmount)} back (${preview.refundPercent}% of ${rupees(preview.paid)}), because it is close to the game.`;
  return `It is too close to the game for a refund: you will not get the ${rupees(preview.paid)} back.`;
};
