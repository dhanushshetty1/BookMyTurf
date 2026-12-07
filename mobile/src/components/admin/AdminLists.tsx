import React, { useState } from 'react';
import { Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Activity, BadgeCheck, CalendarDays, CreditCard, HandCoins, RefreshCw } from 'lucide-react-native';
import { Alert, Badge, Button, ConfirmDialog, EmptyState, Input, Loader, Sheet } from '../ui';
import { colors, space, type } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { adminService } from '../../services';
import { formatDateLabel, formatDateTime, rupees, slotTimeRange } from '../../utils/format';
import { useNow } from '../../utils/useNow';
import { ago } from '../../utils/adminLabels';
import {
  InlineConfirm, LinkLine, ListControls, Pager, RecordCard, StatusBadge, styles, useAction, useAdmin, useAdminList,
} from './shared';

// ---------------------------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------------------------

const BOOKING_FILTERS = [
  { value: '', label: 'All' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'PENDING', label: 'Awaiting payment' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'WALK_IN', label: 'Walk-ins' },
];

/** Every booking; a confirmed one that hasn't finished can be cancelled (refunded when paid online). */
export function AdminBookings({ initialStatus, initialSearch = '' }: { initialStatus: string; initialSearch?: string }) {
  useTheme();
  const { openVenue, openPerson } = useAdmin();
  const list = useAdminList<any>(adminService.bookings, { status: initialStatus, search: initialSearch });
  const [cancelling, setCancelling] = useState<any>(null);
  const { busy, error, setError, run } = useAction();
  const now = useNow();
  return (
    <View>
      <ListControls list={list} placeholder="Entry code, player or venue" filters={BOOKING_FILTERS} />
      {list.loading && !list.data.items.length ? <Loader /> : !list.data.items.length ? <EmptyState icon={CalendarDays} title="No bookings match" /> : list.data.items.map((b) => {
        const who = b.user?.name || b.guestName || 'Guest';
        const cancellable = b.bookingStatus === 'CONFIRMED' && Date.parse(b.slot.endTimeUTC) > now;
        return (
          <RecordCard key={b.id}>
            <View style={styles.rowTop}>
              <Text style={[type.h3, { flex: 1 }]}>{b.bookingCode || '—'}</Text>
              <Text style={type.h3}>{rupees(b.totalAmount)}</Text>
            </View>
            {b.user ? <LinkLine label={who} onPress={() => openPerson(b.user.id)} /> : <Text style={type.body}>{who}{b.guestPhone ? ` · ${b.guestPhone}` : ''}</Text>}
            <LinkLine label={`${b.turf.name} · ${b.court.name}${b.bookingType === 'HALF' ? ' · Half court' : ''}`} onPress={() => openVenue(b.turf.id)} />
            <Text style={type.small}>{formatDateLabel(b.slot.startTimeUTC)} {slotTimeRange(b.slot)} · made {formatDateTime(b.createdAt)}</Text>
            <View style={styles.badges}>
              <StatusBadge status={b.bookingStatus} />
              {b.isOffline ? <Badge label="WALK-IN" tone="warning" /> : null}
              {b.payment?.refund ? <StatusBadge status={b.payment.refund.status} kind="refund" /> : null}
            </View>
            {cancellable ? <Button title="Cancel booking" small variant="danger" onPress={() => { setError(''); setCancelling(b); }} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
          </RecordCard>
        );
      })}
      <Pager list={list} />
      <ConfirmDialog
        visible={Boolean(cancelling)}
        title={`Cancel booking ${cancelling?.bookingCode || ''}?`}
        message={cancelling ? `${cancelling.user?.name || cancelling.guestName || 'The player'} at ${cancelling.turf.name}. ${cancelling.isOffline ? 'It is a walk-in, so there is no online refund.' : 'Paid online bookings are refunded in full automatically (5–7 business days).'} A multi-slot booking is cancelled as a whole.` : ''}
        confirmLabel="Cancel booking"
        cancelLabel="Keep it"
        busy={busy}
        error={error}
        onCancel={() => setCancelling(null)}
        onConfirm={async () => {
          const done = await run(() => adminService.cancelBooking(cancelling.id), `Booking ${cancelling.bookingCode || ''} cancelled.`, 'Could not cancel this booking.');
          if (done !== undefined) setCancelling(null);
        }}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Payments & refunds
// ---------------------------------------------------------------------------------------------

const PAYMENT_FILTERS = [
  { value: '', label: 'All' },
  { value: 'SUCCESS', label: 'Paid' },
  { value: 'PENDING', label: 'Not paid yet' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'REFUNDS', label: 'Refunds' },
  { value: 'REFUND_ATTENTION', label: 'Refunds needing help' },
];
const NEEDS_HELP = ['FAILED', 'RECONCILIATION_REQUIRED'];

export function AdminPayments({ initialStatus, attentionCount, initialSearch = '' }: { initialStatus: string; attentionCount: number; initialSearch?: string }) {
  useTheme();
  const { isSuper } = useAdmin();
  const list = useAdminList<any>(adminService.payments, { status: initialStatus, search: initialSearch });
  const [settling, setSettling] = useState<any>(null);
  const [note, setNote] = useState('');
  const recheck = useAction();
  const settle = useAction();
  const filters = PAYMENT_FILTERS.map((f) => (f.value === 'REFUND_ATTENTION' ? { ...f, count: attentionCount } : f));
  return (
    <View>
      <ListControls list={list} placeholder="Payment id, entry code or email" filters={filters} />
      <Alert message={recheck.error} style={{ marginBottom: space.sm }} />
      {list.loading && !list.data.items.length ? <Loader /> : !list.data.items.length ? (
        <EmptyState icon={CreditCard} title={list.status === 'REFUND_ATTENTION' ? 'Every refund went through' : 'No payments match'} />
      ) : list.data.items.map((p) => {
        const who = p.booking?.user || p.bookingGroup?.user;
        const venue = p.booking?.turf?.name || p.bookingGroup?.turf?.name;
        const codes = p.booking?.bookingCode || (p.bookingGroup?.bookings || []).map((b: any) => b.bookingCode).filter(Boolean).join(', ');
        const refund = p.refund;
        return (
          <RecordCard key={p.id}>
            <View style={styles.rowTop}>
              <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>{codes || 'Payment'}</Text>
              <Text style={type.h3}>{rupees(p.amount)}</Text>
            </View>
            <Text style={type.small} numberOfLines={1}>{[who?.name, venue].filter(Boolean).join(' · ')} · {formatDateTime(p.createdAt)}</Text>
            <Text style={type.small}>Fee {rupees(p.platformFee)} · owner {rupees(p.ownerShare)}</Text>
            <Text style={[type.small, { fontSize: 11 }]} numberOfLines={1} selectable>{p.razorpayPaymentId || p.razorpayOrderId}</Text>
            <View style={styles.badges}>
              <StatusBadge status={p.status} kind="payment" />
              {refund ? <StatusBadge status={refund.status} kind="refund" /> : null}
              {refund ? <Text style={type.small}>{rupees(refund.amountPaise / 100)} refund</Text> : null}
            </View>
            {refund && NEEDS_HELP.includes(refund.status) ? (
              <>
                {refund.failureReason ? <Text style={[type.small, { color: colors.danger }]}>{refund.failureReason}</Text> : null}
                {isSuper ? (
                  <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
                    <Button title="Check again" icon={RefreshCw} small variant="secondary" loading={recheck.busy} onPress={() => void recheck.run(() => adminService.recheckRefund(refund.id), 'Sent back to Razorpay. The result shows here within a few minutes.')} style={{ flex: 1 }} />
                    <Button title="Paid by hand" icon={HandCoins} small variant="secondary" onPress={() => { setNote(''); settle.setError(''); setSettling(p); }} style={{ flex: 1 }} />
                  </View>
                ) : null}
              </>
            ) : null}
          </RecordCard>
        );
      })}
      <Pager list={list} />
      {settling?.refund ? (
        <Sheet visible onClose={() => setSettling(null)} title={`Refund ${rupees(settling.refund.amountPaise / 100)} by hand`}>
          <InlineConfirm
            title="Mark as refunded?"
            message="Only after you have paid the player yourself (UPI or bank transfer). The refund is closed, the player gets a “refund processed” email, and Razorpay is not asked again."
            confirmLabel="Mark as refunded"
            busy={settle.busy}
            error={settle.error}
            onCancel={() => setSettling(null)}
            onConfirm={async () => {
              const done = await settle.run(() => adminService.settleRefund(settling.refund.id, note), 'Refund marked as paid.', 'Could not update this refund.');
              if (done !== undefined) setSettling(null);
            }}
          >
            <Input label="How was it paid?" value={note} onChangeText={setNote} multiline maxLength={500} placeholder="e.g. UPI to 98xxxxxx10, ref 4321" hint="Kept in the activity log." containerStyle={{ marginBottom: 0 }} />
          </InlineConfirm>
        </Sheet>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Owner requests
// ---------------------------------------------------------------------------------------------

const REQUEST_FILTERS = [
  { value: 'PENDING', label: 'Waiting' },
  { value: 'INVITED', label: 'Invited' },
  { value: 'COMPLETED', label: 'Owners now' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: '', label: 'All' },
];

export function AdminRequests({ initialStatus, waiting }: { initialStatus: string; waiting: number }) {
  useTheme();
  const list = useAdminList<any>(adminService.ownerApplications, { status: initialStatus || 'PENDING' });
  const [approving, setApproving] = useState<any>(null);
  const [rejecting, setRejecting] = useState<any>(null);
  const [note, setNote] = useState('');
  const [activated, setActivated] = useState<{ email: string; password: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const { busy, error, setError, run } = useAction();
  const now = useNow();
  const filters = REQUEST_FILTERS.map((f) => (f.value === 'PENDING' ? { ...f, count: waiting } : f));
  const canAct = (a: any) => ['PENDING', 'INVITED'].includes(a.status) || (a.status === 'INVITING' && a.inviteExpiresAt && Date.parse(a.inviteExpiresAt) <= now);

  return (
    <View>
      <ListControls list={list} placeholder="Name, email, phone or venue" filters={filters} />
      {list.loading && !list.data.items.length ? <Loader /> : !list.data.items.length ? (
        <EmptyState icon={BadgeCheck} title={list.status === 'PENDING' ? 'No one is waiting' : 'No requests match'} />
      ) : list.data.items.map((a) => (
        <RecordCard key={a.id}>
          <View style={styles.rowTop}>
            <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>{a.name}</Text>
            <StatusBadge status={a.status} kind="request" />
          </View>
          <Text style={type.small}>{a.email} · {a.phone} (not verified)</Text>
          <Text style={type.body}>{a.turfName} · {a.turfLocation}</Text>
          {a.message ? <Text style={[type.small, { fontStyle: 'italic' }]}>“{a.message}”</Text> : null}
          {a.reviewNote ? <Text style={type.small}>Your note: {a.reviewNote}</Text> : null}
          <Text style={type.small}>Applied {formatDateTime(a.createdAt)}{a.status === 'INVITED' && a.inviteExpiresAt ? ` · link expires ${formatDateTime(a.inviteExpiresAt)}` : ''}</Text>
          {canAct(a) ? (
            <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
              <Button title={a.status === 'PENDING' ? 'Approve' : a.status === 'INVITED' ? 'Resend link' : 'Retry'} small onPress={() => { setError(''); setApproving(a); }} style={{ flex: 1 }} />
              <Button title="Reject" small variant="secondary" onPress={() => { setError(''); setNote(''); setRejecting(a); }} style={{ flex: 1 }} />
            </View>
          ) : null}
        </RecordCard>
      ))}
      <Pager list={list} />

      <ConfirmDialog
        visible={Boolean(approving)}
        destructive={false}
        title={`Approve ${approving?.name || ''}?`}
        message={approving ? `${approving.email} gets a one-time link (valid 48 hours) to set a password and register ${approving.turfName}. The phone number was not verified.` : ''}
        confirmLabel={approving?.status === 'PENDING' ? 'Approve and send link' : 'Send link again'}
        cancelLabel="Not yet"
        busy={busy}
        error={error}
        onCancel={() => setApproving(null)}
        onConfirm={async () => {
          const result: any = await run(() => adminService.inviteOwnerApplicant(approving.id), (r: any) => (r?.activatedDirectly ? `${approving.name} is now an owner.` : `Registration link sent to ${approving.email}.`), 'Could not approve this request.');
          if (result !== undefined) {
            setApproving(null);
            if (result?.activatedDirectly) { setCopied(false); setActivated({ email: result.email, password: result.password ?? null }); }
          }
        }}
      />
      {rejecting ? (
        <Sheet visible onClose={() => setRejecting(null)} title={`Reject ${rejecting.name}?`} subtitle="They are not told the reason and can apply again later.">
          <InlineConfirm title="Reject this request?" message={`${rejecting.turfName} · ${rejecting.email}`} danger confirmLabel="Reject request" busy={busy} error={error} onCancel={() => setRejecting(null)}
            onConfirm={async () => {
              const done = await run(() => adminService.rejectOwnerApplicant(rejecting.id, note.trim() || undefined), 'Request rejected.', 'Could not reject this request.');
              if (done !== undefined) setRejecting(null);
            }}>
            <Input label="What to fix (the applicant sees this)" value={note} onChangeText={setNote} multiline maxLength={1000} placeholder="One point per line, e.g. Upload ownership proof" containerStyle={{ marginBottom: 0 }} />
          </InlineConfirm>
        </Sheet>
      ) : null}
      {activated ? (
        <Sheet visible onClose={() => setActivated(null)} title="Owner can sign in now" subtitle="Development server: owners are activated straight away instead of by email.">
          <View style={{ gap: space.md }}>
            <Text style={type.body}>{activated.email}</Text>
            {activated.password ? <Text style={styles.secret} selectable>{activated.password}</Text> : <Text style={type.small}>Their existing player password.</Text>}
            {activated.password ? <Button title={copied ? 'Copied' : 'Copy login'} variant="secondary" onPress={() => { void Clipboard.setStringAsync(`${activated.email}\n${activated.password}`).then(() => setCopied(true)); }} /> : null}
            <Button title="Done" onPress={() => setActivated(null)} />
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Activity log
// ---------------------------------------------------------------------------------------------

const ACTIVITY_FILTERS = [
  { value: '', label: 'Everything' },
  { value: 'VENUE', label: 'Venues' },
  { value: 'ACCOUNT', label: 'People' },
  { value: 'BOOKING', label: 'Bookings' },
  { value: 'REFUND', label: 'Refunds' },
  { value: 'OWNER_REQUEST', label: 'Owner requests' },
  { value: 'SETTINGS', label: 'Settings' },
];

export function AdminActivity({ initialSearch = '' }: { initialSearch?: string }) {
  useTheme();
  const list = useAdminList<any>(adminService.activity, { search: initialSearch });
  const now = useNow();
  return (
    <View>
      <ListControls list={list} placeholder="What changed or who did it" filters={ACTIVITY_FILTERS} />
      {list.loading && !list.data.items.length ? <Loader /> : !list.data.items.length ? <EmptyState icon={Activity} title="No admin changes yet" /> : list.data.items.map((a) => (
        <RecordCard key={a.id}>
          <Text style={type.body}>{a.summary}</Text>
          {typeof a.details?.note === 'string' ? <Text style={type.small}>Note: {a.details.note}</Text> : null}
          <Text style={type.small}>{a.actorName} · {ago(a.createdAt, now)} · {formatDateTime(a.createdAt)}</Text>
        </RecordCard>
      ))}
      <Pager list={list} />
    </View>
  );
}

