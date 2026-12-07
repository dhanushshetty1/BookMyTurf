import { useState, type FormEvent } from 'react';
import { BadgePercent, Check, Gift, ShieldCheck, X } from 'lucide-react';
import type { Quote } from '../../services/offerService';
import { rupees } from '../../utils/money';
import styles from './Offers.module.css';

/**
 * At checkout: the offer applied, a coupon code box, rewards in progress, the price after the
 * offer and the refund policy. The price comes from the server (`quote`); while it updates, the
 * last one stays on screen.
 */
export default function CheckoutOffers({ quote, loading, error, code, onApplyCode, onRemoveCode, signedIn }: {
  quote: Quote | null;
  loading: boolean;
  error: string;
  /** The code the player applied ('' for none). */
  code: string;
  onApplyCode: (code: string) => void;
  onRemoveCode: () => void;
  signedIn: boolean;
}) {
  const [typed, setTyped] = useState('');
  const [open, setOpen] = useState(false);

  if (!signedIn) return <p className={styles.note}><BadgePercent size={15} /> Log in to see your offers and use a coupon code.</p>;

  const apply = (event: FormEvent) => {
    event.preventDefault();
    const clean = typed.replace(/[\s-]/g, '').toUpperCase();
    if (clean) { onApplyCode(clean); setTyped(''); setOpen(false); }
  };

  return (
    <div className={styles.checkout} aria-busy={loading}>
      {quote?.applied && (
        <div className={styles.applied}>
          <Check size={16} aria-hidden="true" />
          <span><strong>{quote.applied.title}</strong><small>{quote.applied.summary}</small></span>
          <strong className={styles.minus}>−{rupees(quote.applied.discount)}</strong>
        </div>
      )}

      {code ? (
        <div className={styles.codeRow}>
          <span className={styles.codeChip}>{code}<button type="button" onClick={onRemoveCode} aria-label={`Remove code ${code}`}><X size={13} /></button></span>
          {quote?.code && <span className={quote.code.ok ? styles.good : styles.bad} role={quote.code.ok ? 'status' : 'alert'}>{quote.code.message}</span>}
        </div>
      ) : open ? (
        <form className={styles.codeForm} onSubmit={apply}>
          <input value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} placeholder="Enter code" aria-label="Coupon code" maxLength={20} autoFocus />
          <button type="submit" disabled={!typed.trim()}>Apply</button>
          <button type="button" className={styles.textBtn} onClick={() => setOpen(false)}>Cancel</button>
        </form>
      ) : (
        <button type="button" className={styles.textBtn} onClick={() => setOpen(true)}><BadgePercent size={15} /> Have a coupon code?</button>
      )}

      {quote?.rewards.map((reward) => (
        <p key={reward.title} className={styles.reward}><Gift size={14} aria-hidden="true" /> <span><strong>{reward.title}:</strong> {reward.progress}</span></p>
      ))}

      {quote && quote.discount > 0 && (
        <dl className={styles.totals}>
          <div><dt>Price</dt><dd>{rupees(quote.subtotal)}</dd></div>
          <div><dt>Offer</dt><dd className={styles.minus}>−{rupees(quote.discount)}</dd></div>
          <div className={styles.grand}><dt>You pay</dt><dd>{rupees(quote.total)}</dd></div>
        </dl>
      )}
      {error && <p className={styles.bad} role="alert">{error}</p>}

      {quote?.refundPolicy.length ? (
        <details className={styles.policy}>
          <summary><ShieldCheck size={14} aria-hidden="true" /> Cancellation and refunds</summary>
          <ul>{quote.refundPolicy.map((line) => <li key={line}>{line}</li>)}</ul>
        </details>
      ) : null}
    </div>
  );
}
