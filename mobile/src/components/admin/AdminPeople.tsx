import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { KeyRound, LogOut, Mail, Phone, ShieldCheck, ShieldOff, Trash2, User, UserPlus, Users } from 'lucide-react-native';
import { Alert, Badge, Button, EmptyState, Input, Loader, Sheet } from '../ui';
import { space, type } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { adminService } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { formatDateLabel, formatDateTime, rupees, slotTimeRange } from '../../utils/format';
import { isValidPhone, PHONE_ERROR, phoneInputProps, sanitizePhoneInput } from '../../utils/phone';
import { contactEmail, ROLE_LABELS, type AdminRole } from '../../utils/adminLabels';
import {
  Fact, InlineConfirm, LinkLine, ListControls, Pager, RecordCard, StatusBadge, styles, useAction, useAdmin, useAdminList,
} from './shared';

const ROLE_FILTERS = [
  { value: '', label: 'Everyone' },
  { value: 'USER', label: 'Players' },
  { value: 'OWNER', label: 'Owners' },
  { value: 'STAFF', label: 'Admin team' },
];

const AccountBadge = ({ a }: { a: { isActive: boolean; deletedAt?: string | null } }) =>
  (a.deletedAt ? <Badge label="DELETED" tone="neutral" /> : a.isActive ? <Badge label="ACTIVE" tone="success" /> : <Badge label="SUSPENDED" tone="danger" />);

export function AdminPeople({ initialStatus, initialSearch = '' }: { initialStatus: string; initialSearch?: string }) {
  useTheme();
  const { isSuper, openPerson } = useAdmin();
  const list = useAdminList<any>(adminService.accounts, { status: initialStatus, search: initialSearch });
  const [adding, setAdding] = useState<'OWNER' | 'ADMIN' | null>(null);
  return (
    <View>
      {isSuper ? (
        <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.md }}>
          <Button title="Add owner" icon={UserPlus} small variant="secondary" onPress={() => setAdding('OWNER')} style={{ flex: 1 }} />
          <Button title="Add staff admin" icon={UserPlus} small variant="secondary" onPress={() => setAdding('ADMIN')} style={{ flex: 1 }} />
        </View>
      ) : null}
      <ListControls list={list} placeholder="Name, email or phone" filters={ROLE_FILTERS} field="role" />
      {list.status ? <Button title={`Showing ${list.status === 'inactive' ? 'suspended' : list.status} accounts · show all`} small variant="secondary" onPress={() => list.setStatus('')} style={{ marginBottom: space.md }} /> : null}
      {list.loading && !list.data.items.length ? <Loader /> : !list.data.items.length ? <EmptyState icon={Users} title="No one matches" /> : list.data.items.map((a) => (
        <RecordCard key={a.id} onPress={() => openPerson(a.id)} label={`Open ${a.name}`}>
          <View style={styles.rowTop}>
            <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>{a.name}</Text>
            <AccountBadge a={a} />
          </View>
          <Text style={type.small} numberOfLines={1}>{a.deletedAt ? 'Personal details removed' : [a.email, a.phone].filter(Boolean).join(' · ')}</Text>
          <Text style={type.small}>{ROLE_LABELS[a.role as AdminRole]} · joined {formatDateLabel(a.createdAt)}{a._count.bookings ? ` · ${a._count.bookings} bookings` : ''}{a._count.turfs ? ` · ${a._count.turfs} venue${a._count.turfs === 1 ? '' : 's'}` : ''}</Text>
        </RecordCard>
      ))}
      <Pager list={list} />
      {adding ? <AddAccountSheet role={adding} onClose={() => setAdding(null)} /> : null}
    </View>
  );
}

function AddAccountSheet({ role, onClose }: { role: 'OWNER' | 'ADMIN'; onClose: () => void }) {
  useTheme();
  const { busy, error, setError, run } = useAction();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const word = role === 'OWNER' ? 'owner' : 'staff admin';
  const submit = async () => {
    if (form.name.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(form.email.trim()) || form.password.length < 8) {
      setError('Enter a name, a valid email and a first password of at least 8 characters.');
      return;
    }
    if (form.phone && !isValidPhone(form.phone)) { setError(`Phone: ${PHONE_ERROR}`); return; }
    const create = role === 'OWNER' ? adminService.createOwner : adminService.createAdmin;
    const done = await run(() => create({ ...form, email: form.email.trim(), phone: form.phone || undefined }), `${form.name.trim()} can now sign in. Share the password privately.`, `Could not add this ${word}.`);
    if (done !== undefined) onClose();
  };
  return (
    <Sheet
      visible
      full
      onClose={onClose}
      title={`Add ${role === 'OWNER' ? 'an owner' : 'a staff admin'}`}
      subtitle={role === 'OWNER' ? 'For owners you have already checked. Others apply through Owner requests.' : 'Staff admins can see everything and cancel bookings. Only you can change anything else.'}
      footer={<Button title={busy ? 'Adding…' : `Add ${word}`} loading={busy} onPress={() => void submit()} />}
    >
      <Alert message={error} />
      <Input label="Full name" icon={User} value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} maxLength={100} />
      <Input label="Email" icon={Mail} value={form.email} onChangeText={(v) => setForm({ ...form, email: v })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      <Input label="Phone (optional)" icon={Phone} value={form.phone} onChangeText={(v) => setForm({ ...form, phone: sanitizePhoneInput(v) })} {...phoneInputProps} />
      <Input label="First password" icon={KeyRound} value={form.password} onChangeText={(v) => setForm({ ...form, password: v })} autoCapitalize="none" autoCorrect={false} maxLength={64} hint="At least 8 characters. They can change it after signing in." />
    </Sheet>
  );
}

type Pending = 'suspend' | 'reactivate' | 'reset' | 'temporary' | 'signout' | 'delete' | { role: Exclude<AdminRole, 'SUPER_ADMIN'> } | null;

/** One person with every account control. */
export function PersonSheet({ id, onClose }: { id: string; onClose: () => void }) {
  useTheme();
  const { isSuper, reloadKey, currentUserId, openVenue } = useAdmin();
  const [person, setPerson] = useState<any>(null);
  const [loadError, setLoadError] = useState('');
  const [pending, setPending] = useState<Pending>(null);
  const [password, setPassword] = useState<{ email: string; temporaryPassword: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const { busy, error, setError, run } = useAction();

  const load = useCallback(async () => {
    try { setPerson(await adminService.account(id)); setLoadError(''); }
    catch (err) { setLoadError(apiErrorMessage(err, 'Could not load this account.')); }
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey]);

  const canManage = Boolean(person && isSuper && !person.deletedAt && person.role !== 'SUPER_ADMIN' && person.id !== currentUserId);
  const cancel = () => { setPending(null); setError(''); };
  const finish = (done: unknown) => { if (done !== undefined) setPending(null); };
  const roleWord = (r: AdminRole) => (r === 'ADMIN' ? 'a staff admin' : r === 'OWNER' ? 'an owner' : 'a player');

  const confirmView = () => {
    if (!person || !pending) return null;
    if (pending === 'suspend') return <InlineConfirm title={`Suspend ${person.name}?`} danger busy={busy} error={error} confirmLabel="Suspend account" onCancel={cancel}
      message={`They are signed out and can’t sign in or book until you reactivate them. ${person.role === 'OWNER' ? 'Their venues stay as they are; hide them separately if needed.' : 'Their existing bookings stay.'}`}
      onConfirm={async () => finish(await run(() => adminService.setAccountStatus(person.id, false), `${person.name} is suspended.`))} />;
    if (pending === 'reactivate') return <InlineConfirm title={`Reactivate ${person.name}?`} busy={busy} error={error} confirmLabel="Reactivate" onCancel={cancel}
      message="They can sign in and book again."
      onConfirm={async () => finish(await run(() => adminService.setAccountStatus(person.id, true), `${person.name} is active again.`))} />;
    if (pending === 'reset') return <InlineConfirm title={`Help ${person.name} reset their password?`} busy={busy} error={error} confirmLabel="Email a reset code" onCancel={cancel}
      message={`We email a six-digit code to ${contactEmail(person.email) || 'their email'}. They enter it under “Forgot password?” on the login screen and choose a new password themselves, so nobody else sees it. Their current password keeps working until then.`}
      onConfirm={async () => finish(await run(() => adminService.sendResetCode(person.id), `Reset code emailed to ${person.name}.`))}>
      <Button title="Email not reaching them? Make a temporary password" small variant="ghost" disabled={busy} onPress={() => { setError(''); setPending('temporary'); }} />
    </InlineConfirm>;
    if (pending === 'signout') return <InlineConfirm title={`Sign ${person.name} out everywhere?`} busy={busy} error={error} confirmLabel="Sign out everywhere" onCancel={cancel}
      message="Every phone and browser they’re signed in on is logged out at its next action. Their password doesn’t change, so they can sign straight back in. Use this for a lost phone or a shared login."
      onConfirm={async () => finish(await run(() => adminService.signOutEverywhere(person.id), `${person.name} is signed out everywhere.`))} />;
    if (pending === 'temporary') return <InlineConfirm title={`Create a temporary password for ${person.name}?`} busy={busy} error={error} confirmLabel="Create temporary password" onCancel={cancel}
      message="Their current password stops working and they’re signed out everywhere. You get a temporary password to share with them privately (phone or WhatsApp). They can change it after signing in."
      onConfirm={async () => {
        const result = await run(() => adminService.resetPassword(person.id), 'Temporary password created.');
        if (result) { setPending(null); setCopied(false); setPassword(result); }
      }} />;
    if (pending === 'delete') return <InlineConfirm title={`Delete ${person.name}’s account?`} danger busy={busy} error={error} confirmLabel="Delete for good" onCancel={cancel}
      message={`This can’t be undone. Their name, email and phone are wiped; booking and payment history stay for the records.${person.turfs.length ? ` Their ${person.turfs.length === 1 ? 'venue' : `${person.turfs.length} venues`} will be hidden from players.` : ''}`}
      onConfirm={async () => {
        const done = await run(() => adminService.deleteAccount(person.id), `${person.name}’s account was deleted.`, 'Could not delete this account.');
        if (done !== undefined) onClose();
      }} />;
    const next = pending.role;
    return <InlineConfirm title={`Make ${person.name} ${roleWord(next)}?`} danger={next === 'ADMIN'} busy={busy} error={error} confirmLabel="Change role" onCancel={cancel}
      message={`${next === 'ADMIN' ? 'Staff admins can see every account, booking and payment, and cancel bookings.' : next === 'OWNER' ? 'They get the owner dashboard and can register a venue.' : 'They lose access to the owner or admin dashboard.'} They see the change the next time they sign in.`}
      onConfirm={async () => finish(await run(() => adminService.changeRole(person.id, next), `${person.name} is now ${roleWord(next)}.`))} />;
  };

  return (
    <Sheet visible full onClose={onClose} title={person?.name || 'Account'} subtitle={person ? `${ROLE_LABELS[person.role as AdminRole]} · joined ${formatDateLabel(person.createdAt)}` : undefined}>
      <Alert message={loadError} />
      {!person ? (loadError ? null : <Loader />) : password ? (
        <View style={{ gap: space.md }}>
          <Text style={type.h3}>Temporary password</Text>
          <Text style={type.small}>Shown once. Share it privately with {password.email}.</Text>
          <Text style={styles.secret} selectable>{password.temporaryPassword}</Text>
          <Button title={copied ? 'Copied' : 'Copy password'} variant="secondary" onPress={() => { void Clipboard.setStringAsync(password.temporaryPassword).then(() => setCopied(true)); }} />
          <Button title="Done" onPress={() => setPassword(null)} />
        </View>
      ) : pending ? confirmView() : (
        <View>
          <View style={[styles.badges, { marginBottom: space.md }]}>
            <AccountBadge a={person} />
            {person.emailVerifiedAt ? <Badge label="EMAIL VERIFIED" tone="info" /> : null}
          </View>
          {canManage ? (
            <View style={{ gap: space.sm }}>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                {person.isActive
                  ? <Button title="Suspend" icon={ShieldOff} small variant="secondary" onPress={() => setPending('suspend')} style={{ flex: 1 }} />
                  : <Button title="Reactivate" icon={ShieldCheck} small variant="secondary" onPress={() => setPending('reactivate')} style={{ flex: 1 }} />}
                <Button title="Reset password" icon={KeyRound} small variant="secondary" onPress={() => setPending(person.isActive ? 'reset' : 'temporary')} style={{ flex: 1 }} />
              </View>
              {person.isActive ? <Button title="Sign out everywhere" icon={LogOut} small variant="secondary" onPress={() => setPending('signout')} /> : null}
              {!(person.role === 'OWNER' && person.turfs.length) ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {(['USER', 'OWNER', 'ADMIN'] as const).filter((r) => r !== person.role).map((r) => (
                    <Button key={r} title={`Make ${ROLE_LABELS[r].toLowerCase()}`} small variant="secondary" onPress={() => setPending({ role: r })} style={{ flex: 1 }} />
                  ))}
                </View>
              ) : null}
              {person.role !== 'ADMIN' ? <Button title="Delete account" icon={Trash2} small variant="danger" onPress={() => setPending('delete')} /> : null}
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
            <Fact label="Confirmed bookings" value={String(person.stats.confirmedBookings)} />
            <Fact label="Spent" value={rupees(person.stats.spent)} />
          </View>

          <View style={styles.block}>
            <Text style={type.label}>Contact</Text>
            <Text style={type.body}>{person.deletedAt ? 'Personal details removed' : person.email}</Text>
            {person.phone ? <Text style={type.small}>{person.phone}</Text> : null}
          </View>

          {person.turfs.length ? (
            <View style={styles.block}>
              <Text style={type.label}>Venues</Text>
              {person.turfs.map((t: any) => (
                <View key={t.id} style={styles.line}>
                  <View style={{ flex: 1 }}><LinkLine label={t.name} onPress={() => openVenue(t.id)} /><Text style={type.small}>{t.location}</Text></View>
                  <StatusBadge status={t.status} />
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.block}>
            <Text style={type.label}>Recent bookings</Text>
            {person.bookings.length === 0 ? <Text style={type.small}>No bookings yet.</Text> : person.bookings.map((b: any) => (
              <View key={b.id} style={styles.line}>
                <View style={{ flex: 1 }}>
                  <LinkLine label={b.turf.name} onPress={() => openVenue(b.turf.id)} />
                  <Text style={type.small}>{b.court.name} · {formatDateLabel(b.slot.startTimeUTC)} {slotTimeRange(b.slot)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}><Text style={type.h3}>{rupees(b.totalAmount)}</Text><StatusBadge status={b.bookingStatus} /></View>
              </View>
            ))}
          </View>

          {person.activity.length ? (
            <View style={styles.block}>
              <Text style={type.label}>Admin changes</Text>
              {person.activity.map((a: any) => (
                <View key={a.id} style={styles.line}><View style={{ flex: 1 }}><Text style={type.body}>{a.summary}</Text><Text style={type.small}>{a.actorName} · {formatDateTime(a.createdAt)}</Text></View></View>
              ))}
            </View>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}
