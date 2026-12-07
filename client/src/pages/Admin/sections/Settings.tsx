import { useCallback, useEffect, useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { adminService, type RefundPolicy } from '../../../services/adminService';
import { apiErrorMessage } from '../../../utils/apiError';
import { readSetting, settingDraft, versionText } from '../../../utils/appVersion';
import type { PlatformSetting } from '../adminTypes';
import { Confirm, PanelTitle, Pill, useAction, useAdmin } from '../parts';
import styles from '../Admin.module.css';

const show = (s: PlatformSetting, value: number) => {
  if (s.toggle) return value ? 'On' : 'Off';
  if (s.choices) return s.choices[value] ?? String(value);
  if (s.version) return value ? versionText(value) : 'Off';
  if (s.unit === 'Rs') return `Rs ${value.toLocaleString('en-IN')}`;
  return `${value} ${s.unit === '%' ? '%' : s.unit}`;
};

/** Platform rules. The super admin edits them; staff admins can read them. Nothing saves until confirmed. */
export default function Settings() {
  const { isSuper, reloadKey } = useAdmin();
  const [settings, setSettings] = useState<PlatformSetting[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [reviewing, setReviewing] = useState<Record<string, number | null> | null>(null);
  const { busy, run } = useAction();

  const load = useCallback(async () => {
    try {
      const list = await adminService.settings();
      setSettings(list);
      setDraft(Object.fromEntries(list.map((s) => [s.key, settingDraft(s)])));
      setError('');
    } catch (err) { setError(apiErrorMessage(err, 'Could not load the platform settings.')); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey]);

  if (!settings) {
    return <div className={styles.card}>{error ? <div className={styles.inlineError} role="alert">{error} <button type="button" onClick={() => void load()}>Try again</button></div> : <p className={styles.emptyRow}>Loading…</p>}</div>;
  }

  const problems: Record<string, string> = {};
  const changes: Record<string, number> = {};
  for (const s of settings) {
    const read = readSetting(draft[s.key] ?? '', s);
    if (read.problem !== undefined) problems[s.key] = read.problem;
    else if (read.value !== s.value) changes[s.key] = read.value;
  }
  const changed = Object.keys(changes).length > 0;
  const valid = Object.keys(problems).length === 0;

  return (
    <div className={styles.stack}>
      <div className={styles.settingsGrid}>
        {settings.map((s) => (
          <section key={s.key} className={`${styles.card} ${styles.setting}`}>
            <div className={styles.panelTitle}>
              <h3>{s.label}</h3>
              {s.isDefault ? <Pill tone="muted">Default</Pill> : <Pill tone="info">Changed</Pill>}
            </div>
            <p className={styles.muted}>{s.help}</p>
            {s.toggle ? (
              <label className={styles.switch}>
                <input
                  type="checkbox"
                  checked={draft[s.key] === '1'}
                  disabled={!isSuper || busy}
                  aria-label={s.label}
                  onChange={(e) => setDraft({ ...draft, [s.key]: e.target.checked ? '1' : '0' })}
                />
                {draft[s.key] === '1' ? 'On' : 'Off'}
              </label>
            ) : s.choices ? (
              <select
                className={styles.select}
                value={draft[s.key] ?? ''}
                disabled={!isSuper || busy}
                aria-label={s.label}
                onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })}
              >
                {s.choices.map((label, index) => <option key={label} value={String(index)}>{label}</option>)}
              </select>
            ) : s.version ? (
              <label className={styles.settingInput}>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Off"
                  value={draft[s.key] ?? ''}
                  disabled={!isSuper || busy}
                  aria-invalid={Boolean(problems[s.key])}
                  aria-label={s.label}
                  onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })}
                />
                <span>{s.unit}</span>
              </label>
            ) : (
              <label className={styles.settingInput}>
                <input
                  type="number"
                  inputMode="decimal"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={draft[s.key] ?? ''}
                  disabled={!isSuper || busy}
                  aria-invalid={Boolean(problems[s.key])}
                  aria-label={s.label}
                  onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })}
                />
                <span>{s.unit}</span>
              </label>
            )}
            {problems[s.key]
              ? <small className={styles.bad}>{problems[s.key]}</small>
              : <small className={styles.muted}>Default {show(s, s.defaultValue)}{s.toggle || s.choices ? '' : s.version ? ' · like 1.2.0, empty for off' : ` · allowed ${s.min}–${s.max}`}</small>}
            {isSuper && !s.isDefault && (
              <button type="button" className={styles.linkBtn} disabled={busy} onClick={() => setReviewing({ [s.key]: null })}><RotateCcw size={13} /> Back to default</button>
            )}
          </section>
        ))}
      </div>

      {isSuper ? (
        <div className={styles.saveBar}>
          <span className={styles.muted}>{changed ? `${Object.keys(changes).length} unsaved change${Object.keys(changes).length === 1 ? '' : 's'}` : 'Every change is recorded in the activity log.'}</span>
          <div className={styles.rowActions}>
            {changed && <button type="button" className={styles.btnGhost} onClick={() => setDraft(Object.fromEntries(settings.map((s) => [s.key, settingDraft(s)])))}>Undo</button>}
            <button type="button" className={styles.btnPrimary} disabled={!changed || !valid || busy} onClick={() => setReviewing(changes)}>Review and save</button>
          </div>
        </div>
      ) : <p className={styles.muted}>Only the super admin can change these.</p>}

      <RefundSteps />

      {reviewing && (
        <Confirm
          title="Change platform rules?"
          busy={busy}
          confirmLabel="Save changes"
          danger
          onCancel={() => setReviewing(null)}
          message={<>
            <ul className={styles.changeList}>
              {Object.entries(reviewing).map(([key, value]) => {
                const s = settings.find((x) => x.key === key)!;
                return <li key={key}><strong>{s.label}</strong>: {show(s, s.value)} → {show(s, value ?? s.defaultValue)}{value === null ? ' (default)' : ''}</li>;
              })}
            </ul>
            <p>This applies to every venue and player within a minute. Bookings and payments already made keep their old terms.</p>
          </>}
          onConfirm={async () => {
            const result = await run(() => adminService.updateSettings(reviewing), 'Platform rules saved.', 'Could not save the settings.');
            if (result) {
              setReviewing(null);
              setSettings(result);
              setDraft(Object.fromEntries(result.map((s) => [s.key, settingDraft(s)])));
            }
          }}
        />
      )}
    </div>
  );
}

type StepDraft = { hoursBefore: string; percent: string };

/** Why the steps cannot be saved, or ''. Same rules as the server: earlier cancelling never refunds less. */
const stepsProblem = (steps: StepDraft[]) => {
  const parsed = steps.map((s) => ({ hours: Number(s.hoursBefore), percent: Number(s.percent) }));
  if (parsed.some((s, i) => steps[i].hoursBefore.trim() === '' || !Number.isFinite(s.hours) || s.hours < 0 || s.hours > 720 || !Number.isInteger(s.hours * 2))) return 'Hours must be 0 to 720, in half hours.';
  if (parsed.some((s, i) => steps[i].percent.trim() === '' || !Number.isInteger(s.percent) || s.percent < 0 || s.percent > 100)) return 'Refund percent must be a whole number from 0 to 100.';
  const sorted = [...parsed].sort((a, b) => b.hours - a.hours);
  if (sorted.some((s, i) => i > 0 && s.hours === sorted[i - 1].hours)) return 'Each step needs different hours.';
  if (sorted.some((s, i) => i > 0 && s.percent > sorted[i - 1].percent)) return 'Cancelling earlier must never refund less than cancelling later.';
  return '';
};

/**
 * Player cancellation refunds as steps: "cancel 24+ hours before: 100%, 6+ hours: 50%". Owners and
 * admins cancelling always refund in full. No steps means a full refund until the cancel cutoff.
 */
function RefundSteps() {
  const { isSuper, reloadKey } = useAdmin();
  const [policy, setPolicy] = useState<RefundPolicy | null>(null);
  const [draft, setDraft] = useState<StepDraft[]>([]);
  const [error, setError] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const { busy, run } = useAction();

  const show = (p: RefundPolicy) => { setPolicy(p); setDraft(p.steps.map((s) => ({ hoursBefore: String(s.hoursBefore), percent: String(s.percent) }))); };
  const load = useCallback(async () => {
    try { show(await adminService.refundPolicy()); setError(''); }
    catch (err) { setError(apiErrorMessage(err, 'Could not load the refund steps.')); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey]);

  const problem = stepsProblem(draft);
  const steps = draft.map((s) => ({ hoursBefore: Number(s.hoursBefore), percent: Number(s.percent) })).sort((a, b) => b.hoursBefore - a.hoursBefore);
  const changed = policy !== null && JSON.stringify(steps) !== JSON.stringify(policy.steps);
  const setRow = (i: number, patch: Partial<StepDraft>) => setDraft((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <section className={styles.card}>
      <PanelTitle right={policy && (policy.steps.length ? <Pill tone="info">Changed</Pill> : <Pill tone="muted">Default</Pill>)}>Refunds when players cancel</PanelTitle>
      <p className={styles.muted}>How much a player gets back depends on how early they cancel. Cancelling later than every step refunds nothing. With no steps, players get a full refund until the cancel cutoff. When an owner or admin cancels, the player always gets everything back.</p>
      {error && <div className={styles.inlineError} role="alert">{error} <button type="button" onClick={() => void load()}>Try again</button></div>}
      {policy && (
        <>
          <div className={styles.stack} style={{ gap: 8, marginTop: 12 }}>
            {draft.map((row, i) => (
              <div key={i} className={styles.settingInput} style={{ flexWrap: 'wrap' }}>
                <span>Cancel at least</span>
                <input type="number" min={0} max={720} step={0.5} value={row.hoursBefore} disabled={!isSuper || busy} aria-label={`Step ${i + 1}: hours before the game`} onChange={(e) => setRow(i, { hoursBefore: e.target.value })} style={{ width: 90, fontSize: 15 }} />
                <span>hours before: refund</span>
                <input type="number" min={0} max={100} value={row.percent} disabled={!isSuper || busy} aria-label={`Step ${i + 1}: refund percent`} onChange={(e) => setRow(i, { percent: e.target.value })} style={{ width: 80, fontSize: 15 }} />
                <span>%</span>
                {isSuper && <button type="button" className={styles.iconBtn} aria-label={`Remove step ${i + 1}`} disabled={busy} onClick={() => setDraft((rows) => rows.filter((_, j) => j !== i))}><Trash2 size={15} /></button>}
              </div>
            ))}
            {isSuper && draft.length < 6 && (
              <button type="button" className={styles.linkBtn} disabled={busy} onClick={() => setDraft((rows) => [...rows, { hoursBefore: rows.length ? '0' : '24', percent: rows.length ? '0' : '100' }])}><Plus size={14} /> Add a step</button>
            )}
          </div>
          {problem ? <small className={styles.bad}>{problem}</small> : null}
          <div style={{ marginTop: 12 }}>
            <strong>Players read now:</strong>
            <ul className={styles.changeList}>{policy.preview.map((line) => <li key={line}>{line}</li>)}</ul>
          </div>
          {isSuper && (
            <div className={styles.rowActions} style={{ justifyContent: 'flex-end' }}>
              {changed && <button type="button" className={styles.btnGhost} disabled={busy} onClick={() => show(policy)}>Undo</button>}
              <button type="button" className={styles.btnPrimary} disabled={!changed || Boolean(problem) || busy} onClick={() => setReviewing(true)}>Review and save</button>
            </div>
          )}
        </>
      )}
      {reviewing && (
        <Confirm
          title="Change refund steps?"
          danger
          busy={busy}
          confirmLabel="Save refund steps"
          onCancel={() => setReviewing(false)}
          message={<>
            <ul className={styles.changeList}>
              {steps.length ? steps.map((s) => <li key={s.hoursBefore}>Cancel {s.hoursBefore} hours or more before: <strong>{s.percent}% back</strong></li>) : <li>No steps: <strong>full refund</strong> until the cancel cutoff</li>}
              {steps.length > 0 && <li>Later than that: <strong>no refund</strong></li>}
            </ul>
            <p>This applies to cancellations from now on, at every venue. Players see it at checkout.</p>
          </>}
          onConfirm={async () => {
            const saved = await run(() => adminService.saveRefundPolicy(steps), 'Refund steps saved.', 'Could not save the refund steps.');
            if (saved) { show(saved); setReviewing(false); }
          }}
        />
      )}
    </section>
  );
}
