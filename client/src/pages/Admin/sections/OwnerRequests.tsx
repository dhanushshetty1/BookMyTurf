import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { adminService } from '../../../services/adminService';
import { useNow } from '../../../hooks/useNow';
import type { OwnerApplication } from '../adminTypes';
import { dateTime } from '../adminUtils';
import { useAdminList } from '../useAdminList';
import { Confirm, ListCard, Modal, StatusPill, Toolbar, useAction, useAdmin } from '../parts';
import styles from '../Admin.module.css';

const FILTERS = [
  { value: 'PENDING', label: 'Waiting' },
  { value: 'INVITED', label: 'Invited' },
  { value: 'COMPLETED', label: 'Owners now' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: '', label: 'All' },
];

type Activated = { email: string; password: string | null };

/** People asking to list their venue: approve (sends a registration link) or reject. */
export default function OwnerRequests({ initialStatus, waiting }: { initialStatus: string; waiting: number }) {
  const { reloadKey } = useAdmin();
  const list = useAdminList<OwnerApplication>(adminService.ownerApplications, { status: initialStatus || 'PENDING', reloadKey });
  const [approving, setApproving] = useState<OwnerApplication | null>(null);
  const [rejecting, setRejecting] = useState<OwnerApplication | null>(null);
  const [note, setNote] = useState('');
  const [activated, setActivated] = useState<Activated | null>(null);
  const [copied, setCopied] = useState(false);
  const { busy, run } = useAction();
  const now = useNow();
  const filters = FILTERS.map((f) => (f.value === 'PENDING' ? { ...f, count: waiting } : f));

  const canAct = (a: OwnerApplication) => ['PENDING', 'INVITED'].includes(a.status)
    || (a.status === 'INVITING' && Boolean(a.inviteExpiresAt) && Date.parse(a.inviteExpiresAt!) <= now);

  return (
    <>
      <Toolbar list={list} placeholder="Name, email, phone or venue" filters={filters} />
      <ListCard list={list} columns={['Applicant', 'Venue', 'Message', 'Status', 'Applied', '']} empty={list.status === 'PENDING' ? 'No one is waiting.' : 'No requests match.'}>
        {list.data.items.map((a) => (
          <tr key={a.id}>
            <td><strong>{a.name}</strong><small>{a.email}</small><small>{a.phone} · not verified by SMS</small></td>
            <td><strong>{a.turfName}</strong><small>{a.turfLocation}</small></td>
            <td className={styles.messageCell}>{a.message || <span className={styles.muted}>—</span>}{a.reviewNote && <small>Your note: {a.reviewNote}</small>}</td>
            <td>
              <StatusPill status={a.status} kind="request" />
              {a.status === 'INVITED' && a.inviteExpiresAt && <small>Link expires {dateTime(a.inviteExpiresAt)}</small>}
            </td>
            <td>{dateTime(a.createdAt)}</td>
            <td>
              {canAct(a) && (
                <div className={styles.rowActions}>
                  <button type="button" className={styles.btnSmallPrimary} disabled={busy} onClick={() => setApproving(a)}>{a.status === 'PENDING' ? 'Approve' : a.status === 'INVITED' ? 'Resend link' : 'Retry'}</button>
                  <button type="button" className={styles.btnSmall} disabled={busy} onClick={() => { setNote(''); setRejecting(a); }}>Reject</button>
                </div>
              )}
            </td>
          </tr>
        ))}
      </ListCard>

      {approving && (
        <Confirm
          title={`Approve ${approving.name}?`}
          busy={busy}
          confirmLabel={approving.status === 'PENDING' ? 'Approve and send link' : 'Send link again'}
          onCancel={() => setApproving(null)}
          message={<p>{approving.email} gets a one-time link (valid 48 hours) to set a password and register <strong>{approving.turfName}</strong>. Check the person and venue first: the phone number was not verified.</p>}
          onConfirm={async () => {
            const result = await run(() => adminService.inviteOwnerApplicant(approving.id), (r) => (r?.activatedDirectly ? `${approving.name} is now an owner.` : `Registration link sent to ${approving.email}.`), 'Could not approve this request.');
            if (result !== undefined) {
              setApproving(null);
              if (result?.activatedDirectly) { setCopied(false); setActivated({ email: result.email, password: result.password ?? null }); }
            }
          }}
        />
      )}
      {rejecting && (
        <Confirm
          title={`Reject ${rejecting.name}’s request?`}
          danger
          busy={busy}
          confirmLabel="Reject request"
          onCancel={() => setRejecting(null)}
          message={<p>They are not told the reason. They can apply again later.</p>}
          onConfirm={async () => {
            const done = await run(() => adminService.rejectOwnerApplicant(rejecting.id, note.trim() || undefined), 'Request rejected.', 'Could not reject this request.');
            if (done !== undefined) setRejecting(null);
          }}
        >
          <label className={styles.formField}>What to fix (the applicant sees this)
            <textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="One point per line, e.g. Upload ownership proof" />
          </label>
        </Confirm>
      )}
      {activated && (
        <Modal title="Owner can sign in now" subtitle="Development server: owners are activated straight away instead of by email." onClose={() => setActivated(null)}
          footer={<>
            {activated.password && <button type="button" className={styles.btnGhost} onClick={() => { void navigator.clipboard.writeText(`${activated.email}\n${activated.password}`).then(() => setCopied(true)); }}>{copied ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy login</>}</button>}
            <button type="button" className={styles.btnPrimary} onClick={() => setActivated(null)}>Done</button>
          </>}>
          <p className={styles.muted}>Email</p><p><strong>{activated.email}</strong></p>
          <p className={styles.muted}>Password</p>
          {activated.password ? <code className={styles.secret}>{activated.password}</code> : <p>Their existing player password</p>}
        </Modal>
      )}
    </>
  );
}
