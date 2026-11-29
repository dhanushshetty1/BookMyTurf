import { useCallback, useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { adminService } from '../../../services/adminService';
import { apiErrorMessage } from '../../../utils/apiError';
import type { PlatformSetting } from '../adminTypes';
import { Confirm, Pill, useAction, useAdmin } from '../parts';
import styles from '../Admin.module.css';

const show = (s: PlatformSetting, value: number) => `${value} ${s.unit === '%' ? '%' : s.unit}`;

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
      setDraft(Object.fromEntries(list.map((s) => [s.key, String(s.value)])));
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
    const raw = draft[s.key]?.trim() ?? '';
    const value = Number(raw);
    if (raw === '' || !Number.isFinite(value)) problems[s.key] = 'Enter a number.';
    else if (value < s.min || value > s.max) problems[s.key] = `Between ${s.min} and ${s.max}.`;
    else if (s.step >= 1 && !Number.isInteger(value)) problems[s.key] = 'Whole numbers only.';
    else if (value !== s.value) changes[s.key] = value;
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
            {problems[s.key] ? <small className={styles.bad}>{problems[s.key]}</small> : <small className={styles.muted}>Default {show(s, s.defaultValue)} · allowed {s.min}–{s.max}</small>}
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
            {changed && <button type="button" className={styles.btnGhost} onClick={() => setDraft(Object.fromEntries(settings.map((s) => [s.key, String(s.value)])))}>Undo</button>}
            <button type="button" className={styles.btnPrimary} disabled={!changed || !valid || busy} onClick={() => setReviewing(changes)}>Review and save</button>
          </div>
        </div>
      ) : <p className={styles.muted}>Only the super admin can change these.</p>}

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
              setDraft(Object.fromEntries(result.map((s) => [s.key, String(s.value)])));
            }
          }}
        />
      )}
    </div>
  );
}
