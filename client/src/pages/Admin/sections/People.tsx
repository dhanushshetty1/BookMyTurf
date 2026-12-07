import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Check, Copy, KeyRound, LogOut, ShieldOff, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { adminService } from '../../../services/adminService';
import { apiErrorMessage } from '../../../utils/apiError';
import { rupees } from '../../../utils/money';
import { phoneInputProps, sanitizePhoneInput } from '../../../utils/phone';
import type { Account, AccountDetail, Role } from '../adminTypes';
import { contactEmail, dateOnly, initials, plural, ROLE_LABELS, slotTime } from '../adminUtils';
import { useAdminList } from '../useAdminList';
import {
  Confirm, Drawer, Fact, ListCard, Modal, PanelTitle, Pill, RecordLink, StatusPill, Toolbar, useAction, useAdmin,
} from '../parts';
import { ActivityList } from './Activity';
import styles from '../Admin.module.css';

const ROLE_FILTERS = [
  { value: '', label: 'Everyone' },
  { value: 'USER', label: 'Players' },
  { value: 'OWNER', label: 'Owners' },
  { value: 'STAFF', label: 'Admin team' },
];

const accountState = (a: { isActive: boolean; deletedAt?: string | null }) =>
  (a.deletedAt ? <Pill tone="muted">Deleted</Pill> : a.isActive ? <Pill tone="good">Active</Pill> : <Pill tone="bad">Suspended</Pill>);

export default function People({ initialStatus, initialSearch = '' }: { initialStatus: string; initialSearch?: string }) {
  const { reloadKey, isSuper, openPerson } = useAdmin();
  const list = useAdminList<Account>(adminService.accounts, { status: initialStatus, search: initialSearch, reloadKey });
  const [adding, setAdding] = useState<'OWNER' | 'ADMIN' | null>(null);

  return (
    <>
      <Toolbar list={list} placeholder="Name, email or phone" filters={ROLE_FILTERS} field="role">
        <select className={styles.select} aria-label="Account status" value={list.status} onChange={(e) => list.setStatus(e.target.value)}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="inactive">Suspended</option>
          <option value="deleted">Deleted</option>
        </select>
        {isSuper && (
          <>
            <button type="button" className={styles.btnGhost} onClick={() => setAdding('OWNER')}><UserPlus size={15} /> Add owner</button>
            <button type="button" className={styles.btnGhost} onClick={() => setAdding('ADMIN')}><UserPlus size={15} /> Add staff admin</button>
          </>
        )}
      </Toolbar>
      <ListCard list={list} columns={['Person', 'Role', 'Status', 'Venues', 'Bookings', 'Joined']} empty="No one matches.">
        {list.data.items.map((a) => (
          <tr key={a.id} className={styles.clickRow} onClick={() => openPerson(a.id)}>
            <td>
              <div className={styles.cellMain}>
                <span className={styles.avatar} aria-hidden="true">{initials(a.name)}</span>
                <div><strong>{a.name}</strong><small>{a.deletedAt ? 'Personal details removed' : `${a.email}${a.phone ? ` · ${a.phone}` : ''}`}</small></div>
              </div>
            </td>
            <td>{ROLE_LABELS[a.role]}</td>
            <td>{accountState(a)}</td>
            <td>{a._count.turfs || '—'}</td>
            <td>{a._count.bookings ? a._count.bookings.toLocaleString('en-IN') : '—'}</td>
            <td>{dateOnly(a.createdAt)}</td>
          </tr>
        ))}
      </ListCard>
      {adding && <AddAccount role={adding} onClose={() => setAdding(null)} />}
    </>
  );
}

/** Create an owner (who can then register their venue) or a staff admin, with a first password. */
function AddAccount({ role, onClose }: { role: 'OWNER' | 'ADMIN'; onClose: () => void }) {
  const { busy, run } = useAction();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const word = role === 'OWNER' ? 'owner' : 'staff admin';
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const create = role === 'OWNER' ? adminService.createOwner : adminService.createAdmin;
    const done = await run(() => create({ ...form, phone: form.phone || undefined }), `${form.name} can now sign in as ${word === 'owner' ? 'an owner' : 'a staff admin'}. Share the password privately.`, `Could not add this ${word}.`);
    if (done !== undefined) onClose();
  };
  return (
    <Modal
      title={`Add ${word === 'owner' ? 'an owner' : 'a staff admin'}`}
      subtitle={role === 'OWNER' ? 'For owners you have already checked. Others apply through Owner requests.' : 'Staff admins can see everything and cancel bookings. Only you can change anything else.'}
      onClose={onClose}
    >
      <form className={styles.form} onSubmit={(e) => void submit(e)}>
        <label>Full name<input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label>Email<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label>Phone (optional)<input {...phoneInputProps} required={false} value={form.phone} onChange={(e) => setForm({ ...form, phone: sanitizePhoneInput(e.target.value) })} /></label>
        <label>First password<input required minLength={8} maxLength={64} type="text" autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><small>At least 8 characters. They can change it after signing in.</small></label>
        <div className={styles.formFoot}>
          <button type="button" className={styles.btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" className={styles.btnPrimary} disabled={busy}>{busy ? 'Adding…' : `Add ${word}`}</button>
        </div>
      </form>
    </Modal>
  );
}

type Pending = 'suspend' | 'reactivate' | 'reset' | 'temporary' | 'signout' | 'delete' | { role: Exclude<Role, 'SUPER_ADMIN'> } | null;

/** One person in the side panel, with every account control. */
export function PersonDrawer({ id, onClose, currentUserId }: { id: string; onClose: () => void; currentUserId?: string }) {
  const { isSuper, reloadKey, openVenue } = useAdmin();
  const [person, setPerson] = useState<AccountDetail | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<Pending>(null);
  const [password, setPassword] = useState<{ email: string; temporaryPassword: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const { busy, run } = useAction();

  const load = useCallback(async () => {
    try { setPerson(await adminService.account(id)); setError(''); }
    catch (err) { setError(apiErrorMessage(err, 'Could not load this account.')); }
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey]);

  const canManage = Boolean(person && isSuper && !person.deletedAt && person.role !== 'SUPER_ADMIN' && person.id !== currentUserId);
  const finish = (done: unknown) => { if (done !== undefined) setPending(null); };

  return (
    <Drawer
      title={person?.name || 'Account'}
      eyebrow={person ? <>{accountState(person)} <span>{ROLE_LABELS[person.role]} · joined {dateOnly(person.createdAt)}</span></> : 'Loading…'}
      onClose={onClose}
      actions={person && canManage ? (
        <>
          {person.isActive
            ? <button type="button" className={styles.btnGhost} onClick={() => setPending('suspend')}><ShieldOff size={15} /> Suspend</button>
            : <button type="button" className={styles.btnGhost} onClick={() => setPending('reactivate')}><ShieldCheck size={15} /> Reactivate</button>}
          <button type="button" className={styles.btnGhost} onClick={() => setPending(person.isActive ? 'reset' : 'temporary')}><KeyRound size={15} /> Reset password</button>
          {person.isActive && <button type="button" className={styles.btnGhost} onClick={() => setPending('signout')}><LogOut size={15} /> Sign out everywhere</button>}
          {!(person.role === 'OWNER' && person.turfs.length > 0) && <select
            className={styles.select}
            aria-label="Change role"
            value=""
            onChange={(e) => e.target.value && setPending({ role: e.target.value as Exclude<Role, 'SUPER_ADMIN'> })}
          >
            <option value="">Change role…</option>
            {(['USER', 'OWNER', 'ADMIN'] as const).filter((r) => r !== person.role).map((r) => <option key={r} value={r}>Make {ROLE_LABELS[r].toLowerCase()}</option>)}
          </select>}
          {person.role !== 'ADMIN' && <button type="button" className={styles.btnDangerGhost} onClick={() => setPending('delete')}><Trash2 size={15} /> Delete</button>}
        </>
      ) : undefined}
    >
      {error && <div className={styles.inlineError} role="alert">{error} <button type="button" onClick={() => void load()}>Try again</button></div>}
      {person && (
        <>
          <div className={styles.facts}>
            <Fact label="Confirmed bookings">{person.stats.confirmedBookings.toLocaleString('en-IN')}</Fact>
            <Fact label="Spent on bookings">{rupees(person.stats.spent)}</Fact>
            <Fact label="Venues">{person.turfs.length}</Fact>
          </div>
          <div className={styles.block}>
            <PanelTitle>Contact</PanelTitle>
            <p>{person.email} {person.emailVerifiedAt ? <Pill tone="good">Verified</Pill> : <Pill tone="muted">Not verified</Pill>}</p>
            <p className={styles.muted}>{person.phone || 'No phone number'}</p>
          </div>
          {person.turfs.length > 0 && (
            <div className={styles.block}>
              <PanelTitle>Venues</PanelTitle>
              <ul className={styles.rows}>
                {person.turfs.map((t) => (
                  <li key={t.id}><div><RecordLink onClick={() => openVenue(t.id)}>{t.name}</RecordLink><small>{t.location}</small></div><StatusPill status={t.status} /></li>
                ))}
              </ul>
            </div>
          )}
          <div className={styles.block}>
            <PanelTitle>Recent bookings</PanelTitle>
            {person.bookings.length === 0 ? <p className={styles.muted}>No bookings yet.</p> : (
              <ul className={styles.rows}>
                {person.bookings.map((b) => (
                  <li key={b.id}>
                    <div><RecordLink onClick={() => openVenue(b.turf.id)}>{b.turf.name}</RecordLink><small>{b.court.name} · {slotTime(b.slot.startTimeUTC, b.slot.endTimeUTC)}</small></div>
                    <div className={styles.rowEnd}><span>{rupees(b.totalAmount)}</span><StatusPill status={b.bookingStatus} /></div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {person.activity.length > 0 && (
            <div className={styles.block}><PanelTitle>Admin changes</PanelTitle><ActivityList items={person.activity} /></div>
          )}
        </>
      )}

      {person && pending === 'suspend' && (
        <Confirm title={`Suspend ${person.name}?`} danger busy={busy} confirmLabel="Suspend account" onCancel={() => setPending(null)}
          message={<p>They are signed out and can’t sign in or book until you reactivate them. {person.role === 'OWNER' ? 'Their venues stay as they are; hide them separately if needed.' : 'Their existing bookings stay.'}</p>}
          onConfirm={async () => finish(await run(() => adminService.setAccountStatus(person.id, false), `${person.name} is suspended.`))} />
      )}
      {person && pending === 'reactivate' && (
        <Confirm title={`Reactivate ${person.name}?`} busy={busy} confirmLabel="Reactivate" onCancel={() => setPending(null)}
          message={<p>They can sign in and book again.</p>}
          onConfirm={async () => finish(await run(() => adminService.setAccountStatus(person.id, true), `${person.name} is active again.`))} />
      )}
      {person && pending === 'reset' && (
        <Confirm title={`Help ${person.name} reset their password?`} busy={busy} confirmLabel="Email a reset code" onCancel={() => setPending(null)}
          message={<>
            <p>We email a six-digit code to <strong>{contactEmail(person.email) || 'their email'}</strong>. They enter it under “Forgot password?” on the login screen and choose a new password themselves, so nobody else ever sees it. Their current password keeps working until then.</p>
            <p>Email not reaching them? <button type="button" className={styles.linkBtn} onClick={() => setPending('temporary')}>Create a temporary password instead</button></p>
          </>}
          onConfirm={async () => finish(await run(() => adminService.sendResetCode(person.id), `Reset code emailed to ${person.name}.`))} />
      )}
      {person && pending === 'signout' && (
        <Confirm title={`Sign ${person.name} out everywhere?`} busy={busy} confirmLabel="Sign out everywhere" onCancel={() => setPending(null)}
          message={<p>Every phone and browser they’re signed in on is logged out at its next action. Their password doesn’t change, so they can sign straight back in. Use this for a lost phone or a shared login.</p>}
          onConfirm={async () => finish(await run(() => adminService.signOutEverywhere(person.id), `${person.name} is signed out everywhere.`))} />
      )}
      {person && pending === 'temporary' && (
        <Confirm title={`Create a temporary password for ${person.name}?`} busy={busy} confirmLabel="Create temporary password" onCancel={() => setPending(null)}
          message={<p>Their current password stops working and they’re signed out everywhere. You get a temporary password to share with them privately (phone or WhatsApp, never email it to someone else). They can change it after signing in.</p>}
          onConfirm={async () => {
            const result = await run(() => adminService.resetPassword(person.id), 'Temporary password created.');
            if (result) { setPending(null); setCopied(false); setPassword(result); }
          }} />
      )}
      {person && pending && typeof pending === 'object' && (
        <Confirm title={`Make ${person.name} ${pending.role === 'ADMIN' ? 'a staff admin' : pending.role === 'OWNER' ? 'an owner' : 'a player'}?`} busy={busy} confirmLabel="Change role" danger={pending.role === 'ADMIN'} onCancel={() => setPending(null)}
          message={<p>{pending.role === 'ADMIN' ? 'Staff admins can see every account, booking and payment, and cancel bookings.' : pending.role === 'OWNER' ? 'They get the owner dashboard and can register a venue.' : 'They lose access to the owner or admin dashboard.'} They see the change the next time they sign in.</p>}
          onConfirm={async () => finish(await run(() => adminService.changeRole(person.id, pending.role), `${person.name} is now ${ROLE_LABELS[pending.role].toLowerCase()}.`))} />
      )}
      {person && pending === 'delete' && (
        <Confirm title={`Delete ${person.name}’s account?`} danger busy={busy} confirmLabel="Delete for good" onCancel={() => setPending(null)}
          message={<>
            <p>This can’t be undone. Their name, email and phone are wiped; booking and payment history stay for the records.</p>
            {person.turfs.length > 0 && <p><strong>{plural(person.turfs.length, 'venue')} will be hidden from players.</strong></p>}
            <p className={styles.muted}>A checkout in progress in the last 30 minutes blocks deletion; try again after it ends.</p>
          </>}
          onConfirm={async () => {
            const done = await run(() => adminService.deleteAccount(person.id), `${person.name}’s account was deleted.`, 'Could not delete this account.');
            if (done !== undefined) { setPending(null); onClose(); }
          }} />
      )}
      {password && (
        <Modal title="Temporary password" subtitle="Shown once. Copy it now and share it privately." onClose={() => setPassword(null)}
          footer={<>
            <button type="button" className={styles.btnGhost} onClick={() => { void navigator.clipboard.writeText(password.temporaryPassword).then(() => setCopied(true)); }}>{copied ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy</>}</button>
            <button type="button" className={styles.btnPrimary} onClick={() => setPassword(null)}>Done</button>
          </>}>
          <p className={styles.muted}>Sign-in email</p>
          <p><strong>{password.email}</strong></p>
          <code className={styles.secret}>{password.temporaryPassword}</code>
        </Modal>
      )}
    </Drawer>
  );
}
