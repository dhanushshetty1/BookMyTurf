/**
 * The "Signed out" screen's words (design/gate-and-account-moments 40–41), by why the server ended
 * the session: the password was changed on another device (or reset by email), TurfArena support
 * set a new password, or support signed the account out everywhere. The website has the same file
 * (client/src/utils/signedOut.ts).
 */

export type SessionEndReason = 'PASSWORD_CHANGED' | 'PASSWORD_RESET_BY_ADMIN' | 'SIGNED_OUT_BY_ADMIN';

/** What the 401 SESSION_ENDED reply carries. */
export type SessionEnded = { reason: SessionEndReason | null; endedAt: string | null };

export const sessionEndedFrom = (data: unknown): SessionEnded => {
  const reply = (data || {}) as { reason?: unknown; endedAt?: unknown };
  const reasons: SessionEndReason[] = ['PASSWORD_CHANGED', 'PASSWORD_RESET_BY_ADMIN', 'SIGNED_OUT_BY_ADMIN'];
  return {
    reason: reasons.includes(reply.reason as SessionEndReason) ? reply.reason as SessionEndReason : null,
    endedAt: typeof reply.endedAt === 'string' ? reply.endedAt : null,
  };
};

export type SignedOutWords = {
  /** design 40 (the person's own password change) or 41 (TurfArena). */
  byUs: boolean;
  chip: string;
  body: string;
  /** The line under the card's heading ("What happened" rows for 41). */
  reasonLine: string;
  /** Offer a password reset ("This wasn't me" / "Forgot password?"). */
  offerReset: string | null;
};

export function signedOutWords(reason: SessionEndReason | null): SignedOutWords {
  switch (reason) {
    case 'PASSWORD_CHANGED':
      return {
        byUs: false,
        chip: 'Password changed',
        body: 'Your password was changed on another device, so we signed this one out to keep your account safe.',
        reasonLine: 'Password changed',
        offerReset: "This wasn't me",
      };
    case 'PASSWORD_RESET_BY_ADMIN':
      return {
        byUs: true,
        chip: 'Signed out by TurfArena',
        body: 'TurfArena support set a new password for your account and signed it out on every device.',
        reasonLine: 'New password set by support',
        offerReset: 'Forgot password?',
      };
    case 'SIGNED_OUT_BY_ADMIN':
      return {
        byUs: true,
        chip: 'Signed out by TurfArena',
        body: 'TurfArena support signed your account out on every device. Your password hasn\'t changed.',
        reasonLine: 'Signed out by support',
        offerReset: null,
      };
    default:
      return {
        byUs: true,
        chip: 'Session ended',
        body: 'Your session has ended. Sign in again to carry on.',
        reasonLine: 'Session ended',
        offerReset: null,
      };
  }
}
