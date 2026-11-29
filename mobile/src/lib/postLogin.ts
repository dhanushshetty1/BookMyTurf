import type { useRouter } from 'expo-router';
import type { Role } from './session';

/**
 * Where to go after a successful login/registration, mirroring the web app:
 * owners -> owner console, admins -> admin console, players -> back to where
 * they started (e.g. a turf with a cart) or their bookings.
 */
export const navigateAfterLogin = (router: ReturnType<typeof useRouter>, role: Role, opts: { returnBack?: boolean; depth?: number } = {}) => {
  // Login is usually a modal, but it can also be opened directly (deep link, web);
  // dismissing when nothing is presented throws "POP_TO_TOP was not handled".
  const closeModals = () => { if (router.canDismiss()) router.dismissAll(); };
  if (role === 'OWNER') { closeModals(); router.replace('/owner'); return; }
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') { closeModals(); router.replace('/admin'); return; }
  if (opts.returnBack && router.canDismiss()) { router.dismiss(opts.depth || 1); return; }
  router.dismissTo('/account');
};
