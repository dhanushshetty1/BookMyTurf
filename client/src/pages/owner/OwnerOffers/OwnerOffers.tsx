import { useCallback, useEffect, useState } from 'react';
import { Pause, Pencil, Play, Plus, RotateCcw, Square, TicketPercent } from 'lucide-react';
import { offerService, type Offer, type OwnerOfferRule } from '../../../services/offerService';
import OfferEditor from '../../../components/offers/OfferEditor';
import { inputOf, STATUS_LABELS, usesLabel } from '../../../components/offers/offerLabels';
import ConfirmationModal from '../../../components/common/ConfirmationModal/ConfirmationModal';
import { apiErrorMessage } from '../../../utils/apiError';
import { rupees } from '../../../utils/money';
import styles from './OwnerOffers.module.css';
import { OfferLiveMoment } from '../components/OwnerMoments/OwnerMoments';

type Data = { offers: Offer[]; venues: { id: string; name: string }[]; rules: OwnerOfferRule[] };

/** The owner's offers: coupon codes, loyalty rewards and more, within what TurfArena allows. Same as the mobile app. */
export default function OwnerOffers() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [showEnded, setShowEnded] = useState(false);
  const [editing, setEditing] = useState<Offer | 'new' | null>(null);
  const [ending, setEnding] = useState<Offer | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // "Live now" after a new offer is saved.
  const [created, setCreated] = useState<Offer | null>(null);

  const load = useCallback(async () => {
    try { setData(await offerService.ownerOffers()); setError(''); }
    catch (err) { setError(apiErrorMessage(err, 'Could not load your offers. Check your connection and try again.')); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load]);

  const change = async (offer: Offer, action: 'pause' | 'resume' | 'end') => {
    setBusyId(offer.id);
    setActionError('');
    try { await offerService.setOwnerOfferStatus(offer.id, action); await load(); }
    catch (err) { setActionError(apiErrorMessage(err, 'Could not change this offer. Please try again.')); }
    finally { setBusyId(null); }
  };

  if (!data) {
    return (
      <div className={styles.page}>
        <Header onNew={null} />
        {error ? <div className={styles.errorAlert} role="alert">{error} <button type="button" className={styles.linkBtn} onClick={() => void load()}>Try again</button></div>
          : <p className={styles.muted}>Loading offers…</p>}
      </div>
    );
  }

  const allowed = data.rules.filter((r) => r.enabled);
  const running = data.offers.filter((o) => o.status !== 'ENDED');
  const ended = data.offers.filter((o) => o.status === 'ENDED');
  const list = showEnded ? ended : running;
  const canCreate = data.venues.length > 0 && allowed.length > 0;

  return (
    <div className={styles.page}>
      <Header onNew={canCreate ? () => setEditing('new') : null} />
      {actionError && <div className={styles.errorAlert} role="alert">{actionError}</div>}

      {data.venues.length === 0 ? (
        <div className={styles.empty}><TicketPercent size={28} /><p>Register your turf first, then add offers for it.</p></div>
      ) : (
        <>
          <section className={styles.allowed} aria-label="What you can offer">
            {allowed.length ? (
              <p><strong>You can offer:</strong> {allowed.map((r) => `${r.label} (up to ${r.maxPercent}% or ${rupees(r.maxAmount)})`).join(' · ')}</p>
            ) : <p>Offers are switched off for venues right now.</p>}
            <p className={styles.muted}>A booking gets one offer: the one that saves the player most. Discounts come out of your booking amount.</p>
          </section>

          <div className={styles.tabs} role="tablist" aria-label="Which offers">
            <button type="button" role="tab" aria-selected={!showEnded} className={!showEnded ? styles.tabActive : styles.tab} onClick={() => setShowEnded(false)}>Current · {running.length}</button>
            <button type="button" role="tab" aria-selected={showEnded} className={showEnded ? styles.tabActive : styles.tab} onClick={() => setShowEnded(true)}>Ended · {ended.length}</button>
            <button type="button" className={styles.iconBtn} onClick={() => void load()} aria-label="Refresh" title="Refresh"><RotateCcw size={16} /></button>
          </div>

          {list.length === 0 ? (
            <div className={styles.empty}>
              <TicketPercent size={28} />
              <p>{showEnded ? 'No ended offers.' : 'No offers yet. Reward your regulars, welcome new players or share a coupon code.'}</p>
              {!showEnded && canCreate && <button type="button" className={styles.primaryBtn} onClick={() => setEditing('new')}><Plus size={16} /> New offer</button>}
            </div>
          ) : (
            <ul className={styles.list}>
              {list.map((offer) => {
                const status = STATUS_LABELS[offer.status];
                const live = offer.status !== 'ENDED';
                return (
                  <li key={offer.id} className={styles.card}>
                    <div className={styles.cardTop}>
                      <div>
                        <span className={styles.kind}>{offer.kindLabel}</span>
                        <h3>{offer.title}</h3>
                      </div>
                      <span className={`${styles.status} ${styles[`tone_${status.tone}`]}`}>{status.label}</span>
                    </div>
                    <p className={styles.summary}>{offer.summary}</p>
                    {offer.conditions.length > 0 && <p className={styles.muted}>{offer.conditions.join(' · ')}</p>}
                    {offer.code && <p className={styles.codeLine}><span className={styles.code}>{offer.code}</span>{offer.showCode ? 'Shown on your venue page' : 'Private code: share it yourself'}</p>}
                    {data.venues.length > 1 && offer.venue && <p className={styles.muted}>{offer.venue.name}</p>}
                    <div className={styles.cardFoot}>
                      <span className={styles.muted}>{usesLabel(offer)} · {rupees(offer.discountGiven)} given</span>
                      {live && (
                        <div className={styles.actions}>
                          <button type="button" className={styles.actionBtn} onClick={() => setEditing(offer)} disabled={busyId === offer.id}><Pencil size={14} /> Edit</button>
                          {offer.status === 'BLOCKED' ? null : offer.isActive ? (
                            <button type="button" className={styles.actionBtn} onClick={() => void change(offer, 'pause')} disabled={busyId === offer.id}><Pause size={14} /> Pause</button>
                          ) : (
                            <button type="button" className={styles.actionBtn} onClick={() => void change(offer, 'resume')} disabled={busyId === offer.id}><Play size={14} /> Resume</button>
                          )}
                          <button type="button" className={`${styles.actionBtn} ${styles.danger}`} onClick={() => setEnding(offer)} disabled={busyId === offer.id}><Square size={14} /> End</button>
                        </div>
                      )}
                    </div>
                    {offer.status === 'BLOCKED' && <p className={styles.blocked}>TurfArena paused this offer. Contact support to turn it back on.</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {editing && (
        <OfferEditor
          mode="owner"
          initial={editing === 'new' ? null : inputOf(editing)}
          venues={data.venues}
          rules={data.rules}
          onClose={() => setEditing(null)}
          onSubmit={async (input) => {
            const isNew = editing === 'new';
            const saved = isNew ? await offerService.createOwnerOffer(input) : await offerService.updateOwnerOffer(editing.id, input);
            setEditing(null);
            if (isNew) setCreated(saved);
            await load();
          }}
        />
      )}
      {created && (
        <OfferLiveMoment
          offer={created}
          onClose={() => setCreated(null)}
          onEdit={() => { setEditing(created); setCreated(null); }}
          onAll={() => { setCreated(null); setShowEnded(false); }}
        />
      )}

      <ConfirmationModal
        isOpen={Boolean(ending)}
        title="End this offer?"
        message={`"${ending?.title || ''}" stops for new bookings straight away. Bookings that already used it keep their discount. Ended offers can't be restarted.`}
        confirmLabel="End offer"
        cancelLabel="Keep it"
        onConfirm={() => { if (ending) void change(ending, 'end'); setEnding(null); }}
        onCancel={() => setEnding(null)}
      />
    </div>
  );
}

const Header = ({ onNew }: { onNew: (() => void) | null }) => (
  <header className={styles.header}>
    <div>
      <h1 className={styles.title}>Offers</h1>
      <p className={styles.subtitle}>Coupon codes, loyalty rewards and discounts for your players.</p>
    </div>
    {onNew && <button type="button" className={styles.primaryBtn} onClick={onNew}><Plus size={16} /> New offer</button>}
  </header>
);
