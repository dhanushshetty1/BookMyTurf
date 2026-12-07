/**
 * "Back soon" (design 27): TurfArena's server isn't answering. Says it is on our side, retries on
 * a timer and closes itself when the server is back. The app shows the same screen, and can also
 * open saved entry passes there (the website keeps none).
 */
import { useCallback, useEffect, useState } from 'react';
import { Lock, RefreshCw, ServerOff, ShieldCheck, Ticket, WifiOff } from 'lucide-react';
import { MomentScreen } from '../../components/booking/moments/MomentScreen';
import styles from '../../components/booking/moments/Moment.module.css';
import { dismissServerDown, recheckServer, useServerHealth } from './serverHealth';

const RETRY_SECONDS = 30;

export default function ServerDownScreen() {
  const health = useServerHealth();
  if (health === 'down') return <BackSoon />;
  if (health === 'offline') return <Offline />;
  return null;
}

/** How often "You're offline" checks for the connection by itself. */
const OFFLINE_CHECK_MS = 5000;

/** The browser has no connection (design 33): booking and paying wait; it closes itself when back. */
function Offline() {
  const [checking, setChecking] = useState(false);

  const retry = useCallback(async () => {
    setChecking(true);
    await recheckServer();
    setChecking(false);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => { if (navigator.onLine) void recheckServer(); }, OFFLINE_CHECK_MS);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <MomentScreen
      tone="grey" icon={WifiOff} ghost="WIFI"
      chip="Offline · check Wi-Fi or data" title="You're offline"
      body="Booking and paying need a connection. Your bookings are safe."
      onClose={dismissServerDown}
      primary={{ label: 'Try again', icon: RefreshCw, onClick: () => void retry(), busy: checking, busyLabel: 'Checking…' }}
    >
      <div className={styles.card}>
        <div className={styles.infoRow}><Lock size={18} aria-hidden="true" /><div><strong>Booking and paying paused</strong><span>They work again as soon as you're back.</span></div></div>
        <div className={styles.infoRow}><Ticket size={18} aria-hidden="true" /><div><strong>Entry passes are in the app</strong><span>The TurfArena app keeps your next pass on your phone, even offline.</span></div></div>
        <div className={styles.infoRow}><RefreshCw size={18} aria-hidden="true" /><div><strong>We'll reconnect on our own</strong><span>This screen closes when you're online.</span></div></div>
      </div>
    </MomentScreen>
  );
}

function BackSoon() {
  const [left, setLeft] = useState(RETRY_SECONDS);
  const [checking, setChecking] = useState(false);

  const retry = useCallback(async () => {
    setChecking(true);
    const back = await recheckServer();
    setChecking(false);
    if (!back) setLeft(RETRY_SECONDS);
  }, []);

  // Count down a second at a time; at zero, ask the server again.
  useEffect(() => {
    if (checking) return undefined;
    const tick = window.setTimeout(() => {
      if (left <= 1) void retry();
      else setLeft((n) => n - 1);
    }, 1000);
    return () => window.clearTimeout(tick);
  }, [left, checking, retry]);

  return (
    <MomentScreen
      tone="grey" icon={ServerOff} ghost="503"
      chip="Server unreachable · our side" title="Back soon"
      body="Our servers aren't responding. It's on our side: your bookings and payments are safe."
      status={{ text: checking ? 'Checking…' : 'Retrying…', dot: true }}
      onClose={dismissServerDown}
      primary={{ label: 'Try again', icon: RefreshCw, onClick: () => void retry(), busy: checking, busyLabel: 'Checking…' }}
    >
      <div className={styles.card}>
        <div className={styles.infoRow}><ShieldCheck size={18} aria-hidden="true" /><div><strong>Your bookings are safe</strong><span>Nothing booked or paid has changed.</span></div></div>
        <div className={styles.infoRow}><Ticket size={18} aria-hidden="true" /><div><strong>Entry passes are in the app</strong><span>The TurfArena app keeps your next pass on your phone.</span></div></div>
        <div className={styles.infoRow} style={{ alignItems: 'center' }}>
          <RefreshCw size={18} aria-hidden="true" />
          <div style={{ flex: 1 }}><strong>Retrying automatically</strong><span>Next try in</span></div>
          <strong className={styles.bigNumber} style={{ fontSize: 24, marginTop: 0 }} aria-label={`${left} seconds`}>
            {checking ? '…' : `00:${String(Math.max(0, left)).padStart(2, '0')}`}
          </strong>
        </div>
      </div>
    </MomentScreen>
  );
}
