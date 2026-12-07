import { useState, type FormEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { OfferInput, OfferKind, OwnerOfferRule, Sport } from '../../services/offerService';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { apiErrorMessage } from '../../utils/apiError';
import { rupees } from '../../utils/money';
import {
  blankOffer, clockLabel, DAYS, DEFAULT_DISCOUNT, HALF_HOURS, istDateInput, istDayToIso, KIND_LABELS, KINDS, SPORTS,
} from './offerLabels';
import styles from './OfferEditor.module.css';

type Venue = { id: string; name: string };

/** Numbers are edited as text, so a field can be empty while typing. */
type Draft = Omit<OfferInput, 'discountValue' | 'maxDiscount' | 'minAmount' | 'everyN' | 'firstN' | 'minHours' | 'totalLimit' | 'perPlayerLimit' | 'code'> & {
  discountValue: string; maxDiscount: string; minAmount: string; everyN: string; firstN: string; minHours: string;
  totalLimit: string; perPlayerLimit: string; code: string;
};

const text = (value: number | null) => (value === null || value === undefined ? '' : String(value));
const toDraft = (input: OfferInput): Draft => ({
  ...input, code: input.code || '', discountValue: text(input.discountValue), maxDiscount: text(input.maxDiscount), minAmount: text(input.minAmount),
  everyN: text(input.everyN), firstN: text(input.firstN), minHours: text(input.minHours), totalLimit: text(input.totalLimit), perPlayerLimit: text(input.perPlayerLimit),
});
const num = (value: string) => (value.trim() === '' ? null : Number(value));

/**
 * Create or edit an offer. Owners pick from the kinds the super admin allows, within its limits,
 * for one of their venues; the super admin makes platform offers for every venue or one.
 */
export default function OfferEditor({ initial, mode, venues, rules, onSubmit, onClose }: {
  initial: OfferInput | null;
  mode: 'owner' | 'admin';
  venues: Venue[];
  /** Owners only: what they may offer. */
  rules?: OwnerOfferRule[];
  onSubmit: (input: OfferInput) => Promise<unknown>;
  onClose: () => void;
}) {
  const editing = Boolean(initial);
  const allowedKinds = mode === 'owner' ? KINDS.filter((k) => rules?.find((r) => r.kind === k)?.enabled) : KINDS;
  const firstVenue = mode === 'owner' ? venues[0]?.id || null : null;
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial || blankOffer(allowedKinds[0] || 'COUPON', firstVenue)));
  const [moreOpen, setMoreOpen] = useState(() => Boolean(initial && (initial.minAmount || initial.sports.length || initial.startsAt || initial.endsAt || initial.totalLimit)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEscapeKey(onClose, !saving);

  const rule = rules?.find((r) => r.kind === draft.kind);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  /** Switching Rs ↔ %: an untouched starting value moves to the other kind's (Rs 101 ↔ 10%). */
  const pickDiscountType = (discountType: Draft['discountType']) => setDraft((d) => ({
    ...d,
    discountType,
    discountValue: d.discountValue === String(DEFAULT_DISCOUNT[d.discountType]) ? String(DEFAULT_DISCOUNT[discountType]) : d.discountValue,
  }));
  const pickKind = (kind: OfferKind) => {
    // Kind-specific fields start fresh; the name, venue, discount and limits carry over.
    const fresh = toDraft(blankOffer(kind, draft.turfId));
    setDraft({ ...fresh, title: draft.title, discountType: draft.discountType, discountValue: draft.discountValue, maxDiscount: draft.maxDiscount });
  };
  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (mode === 'owner' && !draft.turfId) { setError('Choose the venue for this offer.'); return; }
    const value = num(draft.discountValue);
    if (!value || value <= 0) { setError('Enter the discount.'); return; }
    const input: OfferInput = {
      ...draft,
      title: draft.title.trim(),
      code: draft.kind === 'COUPON' ? draft.code.trim() || null : null,
      discountValue: value,
      maxDiscount: draft.discountType === 'PERCENT' ? num(draft.maxDiscount) : null,
      minAmount: num(draft.minAmount),
      everyN: num(draft.everyN),
      firstN: num(draft.firstN),
      minHours: num(draft.minHours),
      totalLimit: num(draft.totalLimit),
      perPlayerLimit: draft.kind === 'NEW_PLAYER' ? null : num(draft.perPlayerLimit),
    };
    setSaving(true);
    setError('');
    try {
      await onSubmit(input);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save this offer. Please try again.'));
      setSaving(false);
    }
  };

  const limitNote = rule ? `Up to ${rule.maxPercent}% or ${rupees(rule.maxAmount)} off a booking.` : null;

  return (
    <div className={styles.overlay} onMouseDown={() => { if (!saving) onClose(); }}>
      <form className={styles.modal} role="dialog" aria-modal="true" aria-label={editing ? 'Edit offer' : 'New offer'} onMouseDown={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <header className={styles.head}>
          <div>
            <h2>{editing ? 'Edit offer' : mode === 'admin' ? 'New platform offer' : 'New offer'}</h2>
            <p>{mode === 'admin' ? 'Paid by TurfArena: venues are paid their full price.' : 'You give this discount from your booking amount.'}</p>
          </div>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close" disabled={saving}><X size={18} /></button>
        </header>

        <div className={styles.body}>
          <Field label="Kind of offer">
            {editing ? <p className={styles.fixed}>{KIND_LABELS[draft.kind].label}</p> : (
              <div className={styles.kinds} role="radiogroup" aria-label="Kind of offer">
                {allowedKinds.map((kind) => (
                  <button key={kind} type="button" role="radio" aria-checked={draft.kind === kind} className={draft.kind === kind ? styles.kindOn : styles.kind} onClick={() => pickKind(kind)}>
                    <strong>{KIND_LABELS[kind].label}</strong>
                    <span>{KIND_LABELS[kind].help}</span>
                  </button>
                ))}
              </div>
            )}
          </Field>

          <Field label="Name players see" htmlFor="offer-title">
            <input id="offer-title" className={styles.input} value={draft.title} maxLength={60} placeholder={draft.kind === 'NEW_PLAYER' ? 'Welcome offer' : draft.kind === 'LOYALTY' ? 'Regulars reward' : 'Weekend deal'} onChange={(e) => set('title', e.target.value)} required />
          </Field>

          {(mode === 'admin' || venues.length > 1) && (
            <Field label="Where" htmlFor="offer-venue">
              {editing ? <p className={styles.fixed}>{venues.find((v) => v.id === draft.turfId)?.name || (draft.turfId ? 'One venue' : 'Every venue')}</p> : (
                <select id="offer-venue" className={styles.input} value={draft.turfId || ''} onChange={(e) => set('turfId', e.target.value || null)}>
                  {mode === 'admin' && <option value="">Every venue</option>}
                  {venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              )}
            </Field>
          )}

          <Field label="Discount" hint={limitNote}>
            <div className={styles.row}>
              <div className={styles.segment} role="radiogroup" aria-label="Discount type">
                <button type="button" role="radio" aria-checked={draft.discountType === 'FLAT'} className={draft.discountType === 'FLAT' ? styles.segOn : styles.seg} onClick={() => pickDiscountType('FLAT')}>Rs off</button>
                <button type="button" role="radio" aria-checked={draft.discountType === 'PERCENT'} className={draft.discountType === 'PERCENT' ? styles.segOn : styles.seg} onClick={() => pickDiscountType('PERCENT')}>% off</button>
              </div>
              <label className={styles.unitInput}>
                {draft.discountType === 'FLAT' && <span>Rs</span>}
                <input type="number" inputMode="decimal" min={1} max={draft.discountType === 'PERCENT' ? 100 : undefined} value={draft.discountValue} aria-label="Discount amount" onChange={(e) => set('discountValue', e.target.value)} />
                {draft.discountType === 'PERCENT' && <span>%</span>}
              </label>
              {draft.discountType === 'PERCENT' && (
                <label className={styles.unitInput}>
                  <span>Up to Rs</span>
                  <input type="number" inputMode="decimal" min={1} value={draft.maxDiscount} placeholder="No limit" aria-label="Most a booking can save" onChange={(e) => set('maxDiscount', e.target.value)} />
                </label>
              )}
            </div>
          </Field>

          {draft.kind === 'COUPON' && (
            <Field label="Code" htmlFor="offer-code" hint="4 to 15 letters or numbers. Players can type it in any case.">
              <input id="offer-code" className={`${styles.input} ${styles.code}`} value={draft.code} maxLength={20} placeholder="WEEKEND20" onChange={(e) => set('code', e.target.value.toUpperCase())} />
              <label className={styles.check}>
                <input type="checkbox" checked={draft.showCode} onChange={(e) => set('showCode', e.target.checked)} />
                Show the code on the venue page (untick to share it only with people you choose)
              </label>
            </Field>
          )}
          {draft.kind === 'LOYALTY' && (
            <Field label="Reward after every" htmlFor="offer-everyN" hint="Only played bookings count. The reward repeats: after 10, 20, 30…">
              <label className={styles.unitInput}><input id="offer-everyN" type="number" min={2} max={100} value={draft.everyN} onChange={(e) => set('everyN', e.target.value)} /><span>bookings {mode === 'owner' ? 'at your venue' : ''}</span></label>
            </Field>
          )}
          {draft.kind === 'NEW_PLAYER' && (
            <Field label="For the player's first" htmlFor="offer-firstN" hint={mode === 'admin' && !draft.turfId ? 'Counts their bookings anywhere on TurfArena.' : 'Counts their bookings at this venue.'}>
              <label className={styles.unitInput}><input id="offer-firstN" type="number" min={1} max={20} value={draft.firstN} onChange={(e) => set('firstN', e.target.value)} /><span>bookings</span></label>
            </Field>
          )}
          {draft.kind === 'HAPPY_HOURS' && (
            <Field label="When" hint="Slots starting in this window get the discount (India time).">
              <div className={styles.chips} role="group" aria-label="Days">
                {DAYS.map((day, i) => (
                  <button key={day} type="button" aria-pressed={draft.daysOfWeek.includes(i)} className={draft.daysOfWeek.includes(i) ? styles.chipOn : styles.chip} onClick={() => set('daysOfWeek', toggle(draft.daysOfWeek, i).sort())}>{day}</button>
                ))}
              </div>
              <div className={styles.row}>
                <select className={styles.input} aria-label="From" value={draft.startMinute ?? 360} onChange={(e) => set('startMinute', Number(e.target.value))}>
                  {HALF_HOURS.slice(0, -1).map((m) => <option key={m} value={m}>{clockLabel(m)}</option>)}
                </select>
                <span className={styles.to}>to</span>
                <select className={styles.input} aria-label="To" value={draft.endMinute ?? 600} onChange={(e) => set('endMinute', Number(e.target.value))}>
                  {HALF_HOURS.slice(1).map((m) => <option key={m} value={m}>{clockLabel(m)}</option>)}
                </select>
              </div>
            </Field>
          )}
          {draft.kind === 'LONG_BOOKING' && (
            <Field label="Bookings of at least" htmlFor="offer-minHours">
              <label className={styles.unitInput}><input id="offer-minHours" type="number" min={1} max={12} step={0.5} value={draft.minHours} onChange={(e) => set('minHours', e.target.value)} /><span>hours</span></label>
            </Field>
          )}

          <button type="button" className={styles.more} aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
            {moreOpen ? 'Hide' : 'Show'} more rules (minimum amount, sports, dates, limits)
          </button>
          {moreOpen && (
            <div className={styles.moreBody}>
              <Field label="Minimum booking amount" htmlFor="offer-min">
                <label className={styles.unitInput}><span>Rs</span><input id="offer-min" type="number" min={0} value={draft.minAmount} placeholder="Any amount" onChange={(e) => set('minAmount', e.target.value)} /></label>
              </Field>
              <Field label="Sports" hint="None ticked means every sport.">
                <div className={styles.chips} role="group" aria-label="Sports">
                  {SPORTS.map((s) => (
                    <button key={s.value} type="button" aria-pressed={draft.sports.includes(s.value)} className={draft.sports.includes(s.value) ? styles.chipOn : styles.chip} onClick={() => set('sports', toggle<Sport>(draft.sports, s.value))}>{s.label}</button>
                  ))}
                </div>
              </Field>
              <Field label="Dates" hint="Leave empty to start now and run until you end it.">
                <div className={styles.row}>
                  <label className={styles.dateInput}>From<input type="date" value={istDateInput(draft.startsAt)} onChange={(e) => set('startsAt', istDayToIso(e.target.value))} /></label>
                  <label className={styles.dateInput}>Until<input type="date" value={istDateInput(draft.endsAt)} onChange={(e) => set('endsAt', istDayToIso(e.target.value, true))} /></label>
                </div>
              </Field>
              <Field label="Limits">
                <div className={styles.row}>
                  <label className={styles.unitInput}><input type="number" min={1} value={draft.totalLimit} placeholder="No limit" aria-label="Total uses" onChange={(e) => set('totalLimit', e.target.value)} /><span>uses in total</span></label>
                  {draft.kind !== 'NEW_PLAYER' && (
                    <label className={styles.unitInput}><input type="number" min={1} value={draft.perPlayerLimit} placeholder="No limit" aria-label="Uses per player" onChange={(e) => set('perPlayerLimit', e.target.value)} /><span>per player</span></label>
                  )}
                </div>
              </Field>
            </div>
          )}

          {!editing && (
            <label className={styles.check}>
              <input type="checkbox" checked={draft.isActive} onChange={(e) => set('isActive', e.target.checked)} />
              Start the offer now (untick to save it paused)
            </label>
          )}
          {error && <p className={styles.error} role="alert">{error}</p>}
        </div>

        <footer className={styles.foot}>
          <button type="button" className={styles.ghost} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className={styles.primary} disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Create offer'}</button>
        </footer>
      </form>
    </div>
  );
}

const Field = ({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string | null; children: ReactNode }) => (
  <div className={styles.field}>
    {htmlFor ? <label htmlFor={htmlFor} className={styles.label}>{label}</label> : <span className={styles.label}>{label}</span>}
    {children}
    {hint && <small className={styles.hint}>{hint}</small>}
  </div>
);
