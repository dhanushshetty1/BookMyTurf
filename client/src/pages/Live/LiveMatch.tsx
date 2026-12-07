import { useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Radio, Share2 } from 'lucide-react';
import type { RootState } from '../../store';
import { useNow } from '../../hooks/useNow';
import { normalizeCode } from '../../services/liveMatchService';
import { matchStatus } from './cricket';
import { Feed, Overs, Scoreboard, Scorecards } from './MatchDetails';
import LoginToWatch from './LoginToWatch';
import { FullTimeMoment } from './FullTimeMoment';
import { useFullTimeMoment } from './useFullTimeMoment';
import { useWatchMatch } from './useWatchMatch';
import styles from './Live.module.css';

type Tab = 'card' | 'overs' | 'feed';
const TABS: { value: Tab; label: string }[] = [
  { value: 'card', label: 'Scorecard' }, { value: 'overs', label: 'Overs' }, { value: 'feed', label: 'Commentary' },
];

/** "just now", "40s ago", "3 min ago". */
const updatedAgo = (iso: string, now: number) => {
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  return `${Math.round(seconds / 60)} min ago`;
};

/** Watching a match by its code (read only: the score is changed only from the scorer's phone). */
const LiveMatch = () => {
  const { code: rawCode } = useParams<{ code: string }>();
  const { user, isAuthenticated } = useSelector((state: RootState) => state.auth);
  if (!isAuthenticated || !user) return <LoginToWatch />;
  return <LiveMatchView code={normalizeCode(rawCode ?? '')} userId={user.id} />;
};

const LiveMatchView = ({ code, userId }: { code: string | null; userId: string }) => {
  const { match: watched, record, loading, error, stale } = useWatchMatch(code, userId);
  const now = useNow(10_000);
  const [tab, setTab] = useState<Tab>('card');
  const [notice, setNotice] = useState('');
  const fullTime = useFullTimeMoment(record);

  if (loading) {
    return <main className={styles.page}><div className={styles.wrap}><p className={styles.muted}>Finding the match...</p></div></main>;
  }
  if (!watched || !record) {
    return (
      <main className={styles.page}>
        <div className={styles.wrap}>
          <section className={styles.card}>
            <h1 className={styles.title}>Match not available</h1>
            <p className={styles.muted}>{error || 'Could not load this match.'}</p>
            <Link to="/live" className={styles.primaryButton}>Enter another code</Link>
          </section>
        </div>
      </main>
    );
  }

  const share = async () => {
    const url = `${window.location.origin}/live/${watched.code}`;
    const text = `Watch ${watched.summary.title} live on TurfArena. Match code: ${watched.code}`;
    try {
      if (navigator.share) { await navigator.share({ title: watched.summary.title, text, url }); return; }
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setNotice('Link copied.');
    } catch {
      // Closing the share sheet is not an error.
    }
  };

  const live = matchStatus(record) === 'live';
  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <Link to="/live" className={styles.back}><ArrowLeft size={16} /> Watch another match</Link>
        <header className={styles.head}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{watched.summary.title}</h1>
            <span className={live ? styles.livePill : styles.resultPill}>{live ? 'Live' : 'Result'}</span>
          </div>
          <p className={styles.muted} aria-live="polite">
            {watched.summary.turfName} · Match {record.match.matchNo || 1} · {stale ? 'Reconnecting, the score may be behind' : `Updated ${updatedAgo(watched.updatedAt, now)}`}
          </p>
          <div className={styles.codeRow}>
            <span className={styles.code}><Radio size={14} /> {watched.code}</span>
            <button type="button" className={styles.linkButton} onClick={() => { void share(); }}><Share2 size={14} /> Share</button>
            {notice ? <span className={styles.muted}>{notice}</span> : null}
          </div>
          {watched.isScorer && live ? (
            <p className={styles.note}>You are scoring this match. Scoring is done in the TurfArena app; this page only shows the score.</p>
          ) : null}
        </header>

        {error ? <p className={styles.note}>{error}</p> : null}
        <Scoreboard record={record} />

        <div className={styles.tabs} role="tablist" aria-label="Match details">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={tab === t.value}
              className={tab === t.value ? styles.tabActive : styles.tab}
              onClick={() => setTab(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <section className={styles.card} role="tabpanel">
          {tab === 'card' ? <Scorecards record={record} /> : tab === 'overs' ? <Overs record={record} /> : <Feed record={record} />}
        </section>
      </div>
      {fullTime.show && <FullTimeMoment record={record} watchCode={watched.code} onClose={fullTime.close} onScorecard={() => setTab('card')} />}
    </main>
  );
};

export default LiveMatch;
