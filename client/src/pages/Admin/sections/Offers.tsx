import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { adminService } from '../../../services/adminService';
import type { Offer, OwnerOfferRule } from '../../../services/offerService';
import OfferEditor from '../../../components/offers/OfferEditor';
import { inputOf, STATUS_LABELS, usesLabel } from '../../../components/offers/offerLabels';
import { apiErrorMessage } from '../../../utils/apiError';
import { rupees } from '../../../utils/money';
import { dateOnly } from '../adminUtils';
import { useAdminList } from '../useAdminList';
import { Confirm, ListCard, PanelTitle, Pill, RecordLink, Toolbar, useAction, useAdmin } from '../parts';
import styles from '../Admin.module.css';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'PLATFORM', label: 'Platform offers' },
  { value: 'OWNER', label: 'Venue offers' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'ENDED', label: 'Ended' },
];

type Change = { offer: Offer; action: 'pause' | 'resume' | 'end' };

/**
 * Every offer on the platform. The super admin creates platform offers (paid by TurfArena), and can
 * pause or end any venue's offer; below the list, what venues are allowed to offer.
 */
export default function Offers() {
  const { isSuper, reloadKey, openVenue, notify } = useAdmin();
  const list = useAdminList<Offer>(adminService.offers, { reloadKey });
  const [editing, setEditing] = useState<Offer | 'new' | null>(null);
  const [venues, setVenues] = useState<{ id: string; name: string }[]>([]);
  const [change, setChange] = useState<Change | null>(null);
  const { busy, run } = useAction();

  const openEditor = async (target: Offer | 'new') => {
    // Venues to choose from (the 100 newest; platform offers usually cover every venue).
    if (!venues.length) {
      try { setVenues((await adminService.turfs({ pageSize: '100' })).items.map((v: { id: string; name: string }) => ({ id: v.id, name: v.name }))); } catch { /* "Every venue" still works */ }
    }
    setEditing(target);
  };

  const editingVenues = editing && editing !== 'new' && editing.venue && !venues.some((v) => v.id === editing.venue!.id) ? [...venues, editing.venue] : venues;

  return (
    <div className={styles.stack}>
      <Toolbar list={list} placeholder="Offer, code, venue or owner" filters={FILTERS}>
        {isSuper && <button type="button" className={styles.btnPrimary} onClick={() => void openEditor('new')}><Plus size={15} /> New platform offer</button>}
      </Toolbar>
      <ListCard list={list} columns={['Offer', 'Where', 'Paid by', 'Used', 'Status', '']} empty="No offers match.">
        {list.data.items.map((offer) => {
          const status = STATUS_LABELS[offer.status];
          const live = offer.status !== 'ENDED';
          const paused = offer.fundedBy === 'OWNER' ? offer.blockedByAdmin : !offer.isActive;
          return (
            <tr key={offer.id}>
              <td>
                <strong>{offer.title}</strong>
                <small>{offer.kindLabel}: {offer.summary}</small>
                {offer.conditions.length > 0 && <small>{offer.conditions.join(' · ')}</small>}
                {offer.code && !offer.showCode && <small>Private code</small>}
              </td>
              <td>
                {offer.venue ? <RecordLink onClick={() => openVenue(offer.venue!.id)}>{offer.venue.name}</RecordLink> : 'Every venue'}
                {offer.owner && <small>{offer.owner.name}</small>}
              </td>
              <td>{offer.fundedBy === 'PLATFORM' ? <Pill tone="info">TurfArena</Pill> : <Pill tone="muted">Venue</Pill>}</td>
              <td className={styles.num}>{usesLabel(offer)}<small>{rupees(offer.discountGiven)} off</small></td>
              <td><Pill tone={status.tone}>{status.label}</Pill><small>{offer.endedAt ? `Ended ${dateOnly(offer.endedAt)}` : `Since ${dateOnly(offer.createdAt)}`}</small></td>
              <td>
                {isSuper && live && (
                  <div className={styles.rowActions}>
                    {offer.fundedBy === 'PLATFORM' && <button type="button" className={styles.btnSmall} onClick={() => void openEditor(offer)}>Edit</button>}
                    <button type="button" className={styles.btnSmall} onClick={() => setChange({ offer, action: paused ? 'resume' : 'pause' })}>{paused ? 'Resume' : 'Pause'}</button>
                    <button type="button" className={styles.btnDangerGhost} onClick={() => setChange({ offer, action: 'end' })}>End</button>
                  </div>
                )}
              </td>
            </tr>
          );
        })}
      </ListCard>

      <OwnerRules />

      {editing && (
        <OfferEditor
          mode="admin"
          initial={editing === 'new' ? null : inputOf(editing)}
          venues={editingVenues}
          onClose={() => setEditing(null)}
          onSubmit={async (input) => {
            // Errors stay in the form; success closes it and refreshes the list.
            const saved = editing === 'new' ? await adminService.createOffer(input) : await adminService.updateOffer(editing.id, input);
            setEditing(null);
            notify(`Offer "${saved.title}" saved.`);
            list.reload();
          }}
        />
      )}

      {change && (
        <Confirm
          title={`${{ pause: 'Pause', resume: 'Resume', end: 'End' }[change.action]} "${change.offer.title}"?`}
          danger={change.action !== 'resume'}
          busy={busy}
          confirmLabel={{ pause: 'Pause offer', resume: 'Resume offer', end: 'End offer' }[change.action]}
          onCancel={() => setChange(null)}
          message={<p>{changeMessage(change)}</p>}
          onConfirm={async () => {
            const done = await run(() => adminService.setOfferStatus(change.offer.id, change.action), 'Offer updated.', 'Could not change this offer.');
            if (done) setChange(null);
          }}
        />
      )}
    </div>
  );
}

const changeMessage = ({ offer, action }: Change) => {
  const venue = offer.fundedBy === 'OWNER';
  if (action === 'end') return 'It stops for new bookings at once and cannot be restarted. Bookings that already used it keep their discount.';
  if (action === 'pause') return venue
    ? `It stops for new bookings at once, and ${offer.owner?.name || 'the owner'} cannot turn it back on until you resume it.`
    : 'It stops for new bookings until you resume it.';
  return venue ? 'It runs again if the owner has it switched on.' : 'It applies to new bookings again straight away.';
};

/** What venue owners may offer: which kinds, and the largest discount. Changes apply to running offers too. */
function OwnerRules() {
  const { isSuper, reloadKey } = useAdmin();
  const [rules, setRules] = useState<OwnerOfferRule[] | null>(null);
  const [draft, setDraft] = useState<OwnerOfferRule[]>([]);
  const [error, setError] = useState('');
  const { busy, run } = useAction();

  const load = useCallback(async () => {
    try { const list = await adminService.offerRules(); setRules(list); setDraft(list); setError(''); }
    catch (err) { setError(apiErrorMessage(err, 'Could not load the venue offer options.')); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey]);

  const set = (kind: string, patch: Partial<OwnerOfferRule>) => setDraft((list) => list.map((r) => (r.kind === kind ? { ...r, ...patch } : r)));
  const invalid = draft.some((r) => !(r.maxPercent >= 1 && r.maxPercent <= 100) || !(r.maxAmount >= 1 && r.maxAmount <= 100_000));
  const changed = JSON.stringify(draft) !== JSON.stringify(rules);

  return (
    <section className={styles.card}>
      <PanelTitle>What venues can offer</PanelTitle>
      <p className={styles.muted}>Owners create offers from these kinds, within these limits, and pay for them. Turning a kind off or lowering a limit applies to their running offers at once.</p>
      {error && <div className={styles.inlineError} role="alert">{error} <button type="button" onClick={() => void load()}>Try again</button></div>}
      {rules && (
        <div className={styles.tableWrap} style={{ margin: '12px 0 0' }}>
          <table className={styles.table} style={{ minWidth: 620 }}>
            <thead><tr><th>Kind of offer</th><th>Allowed</th><th>Largest percent</th><th>Most off a booking</th></tr></thead>
            <tbody>
              {draft.map((r) => (
                <tr key={r.kind}>
                  <td><strong>{r.label}</strong><small>{r.help}</small></td>
                  <td>
                    <label className={styles.switch}>
                      <input type="checkbox" checked={r.enabled} disabled={!isSuper || busy} onChange={(e) => set(r.kind, { enabled: e.target.checked })} aria-label={`Allow ${r.label} offers`} />
                      {r.enabled ? 'On' : 'Off'}
                    </label>
                  </td>
                  <td>
                    <label className={styles.settingInput}>
                      <input type="number" min={1} max={100} value={r.maxPercent} disabled={!isSuper || busy || !r.enabled} aria-label={`${r.label}: largest percent`} aria-invalid={!(r.maxPercent >= 1 && r.maxPercent <= 100)} onChange={(e) => set(r.kind, { maxPercent: Number(e.target.value) })} style={{ width: 90, fontSize: 15 }} />
                      <span>%</span>
                    </label>
                  </td>
                  <td>
                    <label className={styles.settingInput}>
                      <span>Rs</span>
                      <input type="number" min={1} value={r.maxAmount} disabled={!isSuper || busy || !r.enabled} aria-label={`${r.label}: most off one booking`} aria-invalid={!(r.maxAmount >= 1 && r.maxAmount <= 100_000)} onChange={(e) => set(r.kind, { maxAmount: Number(e.target.value) })} style={{ width: 110, fontSize: 15 }} />
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {isSuper && rules && (
        <div className={styles.rowActions} style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          {changed && <button type="button" className={styles.btnGhost} onClick={() => setDraft(rules)} disabled={busy}>Undo</button>}
          <button
            type="button"
            className={styles.btnPrimary}
            disabled={!changed || invalid || busy}
            onClick={async () => {
              const saved = await run(() => adminService.saveOfferRules(draft), 'Venue offer options saved.', 'Could not save the venue offer options.');
              if (saved) { setRules(saved); setDraft(saved); }
            }}
          >
            Save options
          </button>
        </div>
      )}
    </section>
  );
}
