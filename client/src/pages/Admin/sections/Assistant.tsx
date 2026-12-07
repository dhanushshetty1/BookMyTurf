import { useCallback, useEffect, useState } from 'react';
import { CircleCheck, Settings as SettingsIcon } from 'lucide-react';
import { adminService } from '../../../services/adminService';
import { apiErrorMessage } from '../../../utils/apiError';
import { rupees } from '../../../utils/money';
import type { AssistantOverview } from '../adminTypes';
import { PanelTitle, Pill, useAdmin } from '../parts';
import styles from '../Admin.module.css';

const when = (iso: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(iso));

const Kpi = ({ label, value, hint, hero }: { label: string; value: string; hint: string; hero?: boolean }) => (
  <div className={`${styles.kpi} ${hero ? styles.kpiHero : ''}`}>
    <span className={styles.kpiLabel}>{label}</span>
    <span className={styles.kpiValue}>{value}</span>
    <span className={styles.kpiHint}>{hint}</span>
  </div>
);

/** The assistant (super admin): on or off, today's use and estimated cost, and answers people marked not helpful. */
export default function Assistant() {
  const { reloadKey, go } = useAdmin();
  const [data, setData] = useState<AssistantOverview | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setData(await adminService.assistant()); setError(''); }
    catch (err) { setError(apiErrorMessage(err, 'Could not load the assistant numbers.')); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey]);

  if (!data) {
    return <div className={styles.card}>{error ? <div className={styles.inlineError} role="alert">{error} <button type="button" onClick={() => void load()}>Try again</button></div> : <p className={styles.emptyRow}>Loading…</p>}</div>;
  }
  const { status, today, last7Days, notHelpful } = data;
  const state = !status.configured
    ? <Pill tone="bad">Not set up: add ANTHROPIC_API_KEY on the server</Pill>
    : status.enabled ? <Pill tone="good">On</Pill> : <Pill tone="muted">Off</Pill>;
  const budget = status.dailyBudgetRs ? `of ${rupees(status.dailyBudgetRs)} daily limit` : 'No daily limit';

  return (
    <div className={styles.stack}>
      <section className={styles.card}>
        <PanelTitle right={<button type="button" className={styles.btnGhost} onClick={() => go('settings')}><SettingsIcon size={15} /> Assistant settings</button>}>
          <h3>Assistant</h3>
        </PanelTitle>
        <p className={styles.muted}>
          {state} · {status.model} · {status.messagesPerPersonPerDay} messages per person per day.
          {' '}It looks up live data for the person asking and never books, cancels or changes anything.
        </p>
      </section>

      <section aria-labelledby="assistant-today">
        <h2 id="assistant-today" className={styles.sectionLabel}>Today</h2>
        <div className={styles.kpis}>
          <Kpi label="Messages" value={today.messages.toLocaleString('en-IN')} hint={`from ${today.people.toLocaleString('en-IN')} ${today.people === 1 ? 'person' : 'people'} in ${today.chats.toLocaleString('en-IN')} new chat${today.chats === 1 ? '' : 's'}`} hero />
          <Kpi label="Estimated cost" value={rupees(today.spendRs)} hint={budget} />
          <Kpi label="Failed replies" value={today.failed.toLocaleString('en-IN')} hint={`of ${today.answered.toLocaleString('en-IN')} replies`} />
          <Kpi label="Average reply" value={today.avgReplySeconds === null ? '—' : `${today.avgReplySeconds} s`} hint="Time to the full answer" />
        </div>
      </section>

      <section aria-labelledby="assistant-week">
        <h2 id="assistant-week" className={styles.sectionLabel}>Last 7 days</h2>
        <div className={styles.kpis}>
          <Kpi label="Messages" value={last7Days.messages.toLocaleString('en-IN')} hint="Typed by people" />
          <Kpi label="Estimated cost" value={rupees(last7Days.spendRs)} hint={`At Rs ${status.usdToInr} per US$`} />
          <Kpi label="Helpful" value={last7Days.helpful.toLocaleString('en-IN')} hint="Thumbs up" />
          <Kpi label="Not helpful" value={last7Days.notHelpful.toLocaleString('en-IN')} hint="Thumbs down" />
        </div>
      </section>

      <section className={styles.card} aria-labelledby="assistant-flagged">
        <PanelTitle><h3 id="assistant-flagged">Answers marked not helpful</h3></PanelTitle>
        <p className={styles.muted}>Use these to fix the help articles and lookups (server/src/modules/chat). Who asked is not shown.</p>
        {notHelpful.length === 0 ? (
          <div className={styles.allClear}><CircleCheck size={18} /> None yet.</div>
        ) : (
          <ul className={styles.changeList}>
            {notHelpful.map((f) => (
              <li key={f.id}>
                <small className={styles.muted}>{when(f.at)} · {f.role}{f.lookups.length ? ` · looked up: ${f.lookups.join(', ')}` : ''}</small>
                <p><strong>Q:</strong> {f.question || '—'}</p>
                <p style={{ whiteSpace: 'pre-wrap' }}><strong>A:</strong> {f.answer}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
