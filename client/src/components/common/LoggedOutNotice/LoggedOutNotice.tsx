import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, X } from 'lucide-react';
import styles from './LoggedOutNotice.module.css';

/**
 * "You're logged out" for a few seconds after logging out (Home is opened with state
 * { loggedOut: true }). The state is cleared at once, so refreshing or going back does not show it again.
 */
export default function LoggedOutNotice() {
  const location = useLocation();
  const navigate = useNavigate();
  const [shown, setShown] = useState(() => Boolean((location.state as { loggedOut?: boolean } | null)?.loggedOut));

  useEffect(() => {
    if (!shown) return undefined;
    navigate(location.pathname + location.search, { replace: true, state: null });
    const timer = window.setTimeout(() => setShown(false), 4000);
    return () => window.clearTimeout(timer);
    // Only once, when the page opens after logging out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!shown) return null;
  return (
    <div className={styles.notice} role="status">
      <CheckCircle2 size={18} aria-hidden="true" />
      <span>You're logged out. See you on the turf soon.</span>
      <button type="button" onClick={() => setShown(false)} aria-label="Dismiss"><X size={16} /></button>
    </div>
  );
}
