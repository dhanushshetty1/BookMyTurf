import { useState, type FormEvent } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { Radio } from 'lucide-react';
import type { RootState } from '../../store';
import { normalizeCode } from '../../services/liveMatchService';
import LoginToWatch from './LoginToWatch';
import { listWatched } from './watched';
import styles from './Live.module.css';

/** Watch a cricket match live: type the code the scorer shared, or reopen a recent one. */
const LiveHome = () => {
  const { user, isAuthenticated } = useSelector((state: RootState) => state.auth);
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  if (!isAuthenticated || !user) return <LoginToWatch />;
  const recent = listWatched(user.id);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const normalized = normalizeCode(code);
    if (!normalized) { setError('Match codes are 6 letters and numbers, like K7M4QX.'); return; }
    navigate(`/live/${normalized}`);
  };

  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <section className={styles.card}>
          <p className={styles.eyebrow}><Radio size={14} /> Cricket</p>
          <h1 className={styles.title}>Watch a match live</h1>
          <p className={styles.muted}>Enter the code from the person scoring the match to follow it ball by ball.</p>
          <form className={styles.codeForm} onSubmit={submit} noValidate>
            <label htmlFor="match-code" className={styles.label}>Match code</label>
            <div className={styles.codeInputRow}>
              <input
                id="match-code"
                className={styles.codeInput}
                value={code}
                onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(''); }}
                placeholder="K7M4QX"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={8}
                aria-invalid={!!error}
                aria-describedby={error ? 'match-code-error' : undefined}
              />
              <button type="submit" className={styles.primaryButton}>Watch</button>
            </div>
            {error ? <p id="match-code-error" className={styles.error} role="alert">{error}</p> : null}
          </form>
        </section>

        {recent.length ? (
          <section className={styles.card}>
            <h2 className={styles.sectionTitle}>Recently watched</h2>
            <ul className={styles.recent}>
              {recent.map((m) => (
                <li key={m.code}>
                  <Link to={`/live/${m.code}`} className={styles.recentRow}>
                    <span>
                      <strong>{m.summary.title}</strong>
                      <span className={styles.muted}>{m.summary.resultLine || m.summary.scoreLine}</span>
                    </span>
                    <span className={m.summary.status === 'live' ? styles.livePill : styles.resultPill}>{m.summary.status === 'live' ? 'Live' : 'Result'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </main>
  );
};

export default LiveHome;
