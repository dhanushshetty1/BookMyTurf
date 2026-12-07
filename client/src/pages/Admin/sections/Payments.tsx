import { useState } from 'react';
import { RefreshCw, HandCoins } from 'lucide-react';
import { adminService } from '../../../services/adminService';
import { rupees } from '../../../utils/money';
import type { AdminPayment } from '../adminTypes';
import { dateTime } from '../adminUtils';
import { useAdminList } from '../useAdminList';
import { Confirm, ListCard, StatusPill, Toolbar, useAction, useAdmin } from '../parts';
import styles from '../Admin.module.css';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'SUCCESS', label: 'Paid' },
  { value: 'PENDING', label: 'Not paid yet' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'REFUNDS', label: 'Refunds' },
  { value: 'REFUND_ATTENTION', label: 'Refunds needing help' },
];

const NEEDS_HELP = ['FAILED', 'RECONCILIATION_REQUIRED'];

/** Online payments and their refunds. Refunds Razorpay could not finish can be checked again or settled by hand. */
export default function Payments({ initialStatus, attentionCount, initialSearch = '' }: { initialStatus: string; attentionCount: number; initialSearch?: string }) {
  const { reloadKey, isSuper } = useAdmin();
  const list = useAdminList<AdminPayment>(adminService.payments, { status: initialStatus, search: initialSearch, reloadKey });
  const [settling, setSettling] = useState<AdminPayment | null>(null);
  const [note, setNote] = useState('');
  const { busy, run } = useAction();
  const filters = FILTERS.map((f) => (f.value === 'REFUND_ATTENTION' ? { ...f, count: attentionCount } : f));

  return (
    <>
      <Toolbar list={list} placeholder="Order id, payment id, entry code or email" filters={filters} />
      <ListCard list={list} columns={['Payment', 'Booking', 'Status', 'Amount', 'Refund']} empty={list.status === 'REFUND_ATTENTION' ? 'Every refund went through.' : 'No payments match.'}>
        {list.data.items.map((p) => {
          const who = p.booking?.user || p.bookingGroup?.user;
          const venue = p.booking?.turf?.name || p.bookingGroup?.turf?.name;
          const codes = p.booking?.bookingCode || p.bookingGroup?.bookings.map((b) => b.bookingCode).filter(Boolean).join(', ');
          const refund = p.refund;
          return (
            <tr key={p.id}>
              <td><strong className={styles.mono}>{p.razorpayPaymentId || p.razorpayOrderId}</strong><small>{dateTime(p.createdAt)}{p.failureReason ? ` · ${p.failureReason}` : ''}</small></td>
              <td><strong>{codes || '—'}</strong><small>{[who?.name, venue].filter(Boolean).join(' · ')}</small></td>
              <td><StatusPill status={p.status} kind="payment" /></td>
              <td className={styles.num}>{rupees(p.amount)}<small>Fee {rupees(p.platformFee)} · owner {rupees(p.ownerShare)}</small></td>
              <td>
                {refund ? (
                  <div className={styles.refundCell}>
                    <div className={styles.pills}><StatusPill status={refund.status} kind="refund" /><span>{rupees(refund.amountPaise / 100)}</span></div>
                    {refund.failureReason && NEEDS_HELP.includes(refund.status) && <small className={styles.bad}>{refund.failureReason}</small>}
                    {isSuper && NEEDS_HELP.includes(refund.status) && (
                      <div className={styles.rowActions}>
                        <button type="button" className={styles.btnSmall} disabled={busy} onClick={() => void run(() => adminService.recheckRefund(refund.id), 'Sent back to Razorpay. The result shows here within a few minutes.')}><RefreshCw size={13} /> Check again</button>
                        <button type="button" className={styles.btnSmall} disabled={busy} onClick={() => { setNote(''); setSettling(p); }}><HandCoins size={13} /> Paid by hand</button>
                      </div>
                    )}
                  </div>
                ) : <span className={styles.muted}>—</span>}
              </td>
            </tr>
          );
        })}
      </ListCard>
      {settling?.refund && (
        <Confirm
          title={`Mark ${rupees(settling.refund.amountPaise / 100)} as refunded by hand?`}
          busy={busy}
          confirmLabel="Mark as refunded"
          onCancel={() => setSettling(null)}
          message={<p>Only do this after you have paid the player yourself (for example by UPI or bank transfer). The refund is closed, the player gets a “refund processed” email, and Razorpay is not asked again.</p>}
          onConfirm={async () => {
            const done = await run(() => adminService.settleRefund(settling.refund!.id, note), 'Refund marked as paid.', 'Could not update this refund.');
            if (done !== undefined) setSettling(null);
          }}
        >
          <label className={styles.formField}>How was it paid?
            <textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. UPI to 98xxxxxx10, ref 4321" />
            <small>Kept in the activity log.</small>
          </label>
        </Confirm>
      )}
    </>
  );
}
