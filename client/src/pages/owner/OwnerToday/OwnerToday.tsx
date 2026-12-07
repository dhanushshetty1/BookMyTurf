import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, ChevronRight, LayoutGrid, RotateCcw, ScanLine, XCircle, Zap } from 'lucide-react';
import { bookingService, type OwnerOverview, type OwnerTodayGame } from '../../../services/bookingService';
import { apiErrorMessage } from '../../../utils/apiError';
import { formatTime } from '../../../utils/formatTime';
import { rupees } from '../../../utils/money';
import { findByCode, gameProgress, gameState, splitGames, timeToGo } from '../../../utils/liveGames';
import styles from './OwnerToday.module.css';
import { useNow } from '../../../hooks/useNow';
import { openChat } from '../../../features/chat/openChat';
import { gateRefusalFrom, type GateScan } from '../../../utils/gateScan';
import { GateScanMoment } from '../components/GateScanMoment/GateScanMoment';

interface OwnerTodayProps {
  /** Bump to reload, e.g. after a walk-in booking is added. */
  refreshKey: number;
  onOfflineBooking: () => void;
  /** Opens the day board (every court, hour by hour). */
  onOpenBoard: () => void;
  onOpenBookings: () => void;
  /** Opens Bookings searched for an entry code (from a gate result). */
  onFindBooking: (code: string) => void;
}

const longDate = (isoDate: string) =>
  new Date(`${isoDate}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

const courtsLabel = (game: OwnerTodayGame) =>
  `${game.courts.join(', ') || 'Court'}${game.bookingType === 'HALF' ? ' · Half court' : ''}`;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** How often today's games are fetched again (the mobile app uses the same). */
const POLL_MS = 2 * 60_000;

/** The owner's home: who is on court right now, what's next, and today's takings. */
const OwnerToday: React.FC<OwnerTodayProps> = ({ refreshKey, onOfflineBooking, onOpenBookings, onFindBooking, onOpenBoard }) => {
  const [data, setData] = useState<OwnerOverview | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const now = useNow(30_000);

  const load = useCallback(async () => {
    try {
      setData(await bookingService.getOwnerOverview());
      setError('');
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load today's overview. Check your connection and try again."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, refreshKey]);

  // `now` (above) keeps "live" and "min left" current; this poll picks up new bookings.
  // A hidden tab doesn't poll, and catches up as soon as the owner comes back to it.
  useEffect(() => {
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  if (isLoading) {
    return (
      <div className={styles.loading}>
        <RotateCcw className="animate-spin" size={28} />
        <p>Loading today...</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className={styles.errorBox} role="alert">
        <p>{error}</p>
        <button type="button" className={styles.secondaryBtn} onClick={() => { setIsLoading(true); void load(); }}>Try again</button>
      </div>
    );
  }

  const { today, week, schedule } = data;
  const groups = splitGames(schedule, now);
  const upcoming = [...groups.soon, ...groups.later];

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>{longDate(data.date)}</p>
          <h1 className={styles.title}>Today</h1>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.primaryBtn} onClick={onOfflineBooking}>
            <Zap size={16} /> Walk-in booking
          </button>
          <button type="button" className={styles.secondaryBtn} onClick={onOpenBoard}>
            <LayoutGrid size={16} /> Day board
          </button>
          <button type="button" className={styles.iconBtn} onClick={() => void load()} aria-label="Refresh" title="Refresh">
            <RotateCcw size={16} />
          </button>
        </div>
      </header>

      {error && <p className={styles.inlineError} role="alert">{error}</p>}

      <LiveNow live={groups.live} soon={groups.soon} next={groups.later[0]} now={now} />

      <section className={styles.stats} aria-label="Today at a glance">
        <div className={`${styles.stat} ${styles.statHero}`}>
          <span className={styles.statLabel}>Earned today</span>
          <span className={styles.statValue}>{rupees(today.revenue)}</span>
          <span className={styles.statHint}>from {plural(today.games, 'game')}</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Games today</span>
          <span className={styles.statValue}>{today.games}</span>
          <span className={styles.statHint}>
            {upcoming.length ? `${upcoming.length} still to come` : groups.live.length ? 'Last games on court' : 'All done for today'}
          </span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Last 7 days</span>
          <span className={styles.statValue}>{rupees(week.revenue)}</span>
          <span className={styles.statHint}>from {plural(week.games, 'game')}</span>
        </div>
        <CodeCheck games={schedule} now={now} onCheckedIn={() => void load()} onFindBooking={onFindBooking} />
      </section>

      <section className={styles.panel} aria-labelledby="today-schedule">
        <div className={styles.panelHead}>
          <h2 id="today-schedule">Today&apos;s schedule</h2>
          <button type="button" className={styles.linkBtn} onClick={onOpenBookings}>
            All bookings <ChevronRight size={14} />
          </button>
        </div>

        {schedule.length === 0 ? (
          <div className={styles.empty}>
            <CalendarClock size={28} />
            <p>No games booked today.</p>
            <span>Players who turn up at the venue can be added with Walk-in booking.</span>
          </div>
        ) : (
          <>
            {groups.live.length > 0 && <GameGroup title="On court" games={groups.live} variant="live" />}
            {upcoming.length > 0 && <GameGroup title="Up next" games={upcoming} variant="next" />}
            {groups.done.length > 0 && <GameGroup title="Finished" games={groups.done} variant="done" />}
          </>
        )}
      </section>
    </div>
  );
};

/**
 * The gate: type the code on a player's pass (phones can scan its QR in the app). A code from
 * today's games shows who it is as you type; Check in marks them arrived (their open pass turns
 * into "You're in").
 */
const CodeCheck: React.FC<{ games: OwnerTodayGame[]; now: number; onCheckedIn: () => void; onFindBooking: (code: string) => void }> = ({ games, now, onCheckedIn, onFindBooking }) => {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  // The full-screen answer (Checked in, Already in, Too early, Not valid).
  const [scan, setScan] = useState<GateScan | null>(null);
  const [scanBusy, setScanBusy] = useState<'undo' | 'early' | null>(null);
  const match = findByCode(games, code);
  const state = match ? gameState(match, now) : null;

  const checkIn = async (value = code, early = false) => {
    setBusy(true);
    setResult(null);
    try {
      setScan({ pass: await bookingService.checkIn(value, early) });
      setCode('');
      onCheckedIn();
    } catch (err) {
      const refusal = gateRefusalFrom((err as { response?: { data?: unknown } })?.response?.data, value.trim().toUpperCase());
      if (refusal) {
        setScan({ refusal });
        setCode('');
      } else {
        setScan(null);
        setResult({ ok: false, text: apiErrorMessage(err, 'Could not check in this pass. Try again.') });
      }
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    const pass = scan?.pass;
    if (!pass) return;
    setScanBusy('undo');
    try {
      await bookingService.undoCheckIn(pass.code);
      setResult({ ok: true, text: `Check-in undone for ${pass.name}. Check them in again when they arrive.` });
      onCheckedIn();
    } catch (err) {
      setResult({ ok: false, text: apiErrorMessage(err, 'Could not undo the check-in. Try again.') });
    } finally {
      setScan(null);
      setScanBusy(null);
    }
  };

  const allowEarly = async () => {
    const passCode = scan?.refusal?.details.code;
    if (!passCode) return;
    setScanBusy('early');
    await checkIn(passCode, true);
    setScanBusy(null);
  };

  const closeScan = () => {
    setScan(null);
    window.setTimeout(() => document.getElementById('entry-code')?.focus(), 0);
  };

  const gate = scan && (
    <GateScanMoment
      scan={scan}
      now={now}
      busy={scanBusy}
      onClose={closeScan}
      onNext={() => { setResult(null); closeScan(); }}
      onUndo={() => void undo()}
      onAllowEarly={() => void allowEarly()}
      onFind={(passCode) => { setScan(null); onFindBooking(passCode); }}
      onHelp={() => { setScan(null); openChat(); }}
    />
  );

  return (
    <form className={`${styles.stat} ${styles.codeCheck}`} onSubmit={(e) => { e.preventDefault(); if (code.trim() && !busy) void checkIn(); }}>
      <label htmlFor="entry-code" className={styles.statLabel}>Gate check-in</label>
      <div className={styles.codeInput}>
        <ScanLine size={16} aria-hidden="true" />
        <input
          id="entry-code"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Entry code, e.g. 145204"
          value={code}
          onChange={(e) => { setCode(e.target.value); setResult(null); }}
        />
        <button type="submit" className={styles.checkInBtn} disabled={!code.trim() || busy}>{busy ? 'Checking…' : 'Check in'}</button>
      </div>
      <div aria-live="polite" className={styles.codeResult}>
        {result ? (
          <span className={result.ok ? styles.codeOk : styles.codeBad}>
            {result.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}<span>{result.text}</span>
          </span>
        ) : !code.trim() ? (
          <span className={styles.statHint}>Players show a QR and a code on their pass. Scan the QR with the TurfArena app.</span>
        ) : match ? (
          <span className={state === 'done' ? styles.codeWarn : styles.codeOk}>
            {state === 'done' ? <XCircle size={14} /> : <CheckCircle2 size={14} />}
            <span>
              <strong>{match.customerName}</strong> · {courtsLabel(match)} · {formatTime(match.startTimeUTC)}–{formatTime(match.endTimeUTC)}
              {' · '}
              {match.checkedInAt ? `checked in ${formatTime(match.checkedInAt)}` : state === 'live' ? 'on now' : state === 'done' ? 'already finished' : `starts ${timeToGo(match, now)}`}
            </span>
          </span>
        ) : (
          <span className={styles.codeBad}><XCircle size={14} /> No booking today with this code</span>
        )}
      </div>
      {gate}
    </form>
  );
};

/** Games on court right now and those starting within the hour; one quiet line when there are none. */
const LiveNow: React.FC<{ live: OwnerTodayGame[]; soon: OwnerTodayGame[]; next?: OwnerTodayGame; now: number }> = ({ live, soon, next, now }) => {
  if (!live.length && !soon.length) {
    return (
      <section className={styles.liveIdle} aria-label="Live now">
        <span className={styles.idleDot} aria-hidden="true" />
        <span>
          <strong>No games on court right now.</strong>{' '}
          {next
            ? `Next: ${formatTime(next.startTimeUTC)} · ${courtsLabel(next)} · ${next.customerName} (${timeToGo(next, now)})`
            : 'No more games booked today.'}
        </span>
      </section>
    );
  }

  return (
    <section className={styles.live} aria-labelledby="live-now">
      {live.length > 0 && (
        <>
          <h2 id="live-now" className={styles.liveTitle}>
            <span className={styles.liveDot} aria-hidden="true" /> Live now
            <span className={styles.liveCount}>{plural(live.length, 'game')} on court</span>
          </h2>
          <div className={styles.liveGrid}>
            {live.map((game) => (
              <article key={game.id} className={styles.liveCard}>
                <div className={styles.liveCardTop}>
                  <span className={styles.liveCourt}>{courtsLabel(game)}</span>
                  <span className={styles.liveLeft}>{timeToGo(game, now)}</span>
                </div>
                <p className={styles.liveName}>{game.customerName}</p>
                <div className={styles.liveMeta}>
                  <span>{formatTime(game.startTimeUTC)} – {formatTime(game.endTimeUTC)}</span>
                  {game.bookingCode && <span className={styles.code}>Code {game.bookingCode}</span>}
                  {game.isOffline && <span className={styles.tagWalkIn}>Walk-in</span>}
                  {game.checkedInAt && <span className={styles.tagCheckedIn}>Checked in</span>}
                </div>
                <div
                  className={styles.progress}
                  role="progressbar"
                  aria-label={`${game.customerName} on ${courtsLabel(game)}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(gameProgress(game, now) * 100)}
                >
                  <span style={{ width: `${gameProgress(game, now) * 100}%` }} />
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {soon.length > 0 && (
        <div className={styles.soon}>
          <h3 className={styles.soonTitle}>{live.length ? 'Starting soon' : 'No games on court right now · starting soon'}</h3>
          <ul className={styles.soonList}>
            {soon.map((game) => (
              <li key={game.id}>
                <strong>{formatTime(game.startTimeUTC)}</strong>
                <span className={styles.soonCourt}>{courtsLabel(game)}</span>
                <span className={styles.soonName}>{game.customerName}</span>
                {game.bookingCode && <span className={styles.code}>Code {game.bookingCode}</span>}
                <span className={styles.soonIn}>{timeToGo(game, now)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};

const GameGroup: React.FC<{ title: string; games: OwnerTodayGame[]; variant: 'live' | 'next' | 'done' }> = ({ title, games, variant }) => (
  <div className={styles.group}>
    <h3 className={styles.groupTitle}>{title}</h3>
    <ul className={styles.games}>
      {games.map((game) => (
        <li key={game.id} className={`${styles.game} ${variant === 'done' ? styles.gameDone : ''} ${variant === 'live' ? styles.gameLive : ''}`}>
          <div className={styles.gameTime}>
            <strong>{formatTime(game.startTimeUTC)}</strong>
            <span>{formatTime(game.endTimeUTC)}</span>
          </div>
          <div className={styles.gameMain}>
            <strong>{game.customerName}</strong>
            <span>
              {courtsLabel(game)}
              {game.bookingCode ? ` · Code ${game.bookingCode}` : ''}
            </span>
          </div>
          <div className={styles.gameSide}>
            <strong>{rupees(game.totalAmount)}</strong>
            {game.checkedInAt && <span className={styles.tagCheckedIn}>Checked in</span>}
            {game.isOffline && <span className={styles.tagWalkIn}>Walk-in</span>}
          </div>
        </li>
      ))}
    </ul>
  </div>
);

export default OwnerToday;
