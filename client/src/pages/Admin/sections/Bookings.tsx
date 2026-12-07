import { useState } from 'react';
import { adminService } from '../../../services/adminService';
import { rupees } from '../../../utils/money';
import { useNow } from '../../../hooks/useNow';
import type { AdminBooking } from '../adminTypes';
import { contactEmail, dateTime, slotTime } from '../adminUtils';
import { useAdminList } from '../useAdminList';
import { Confirm, ListCard, Pill, RecordLink, StatusPill, Toolbar, useAction, useAdmin } from '../parts';
import styles from '../Admin.module.css';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'PENDING', label: 'Awaiting payment' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'WALK_IN', label: 'Walk-ins' },
];

/** Every booking on the platform; any confirmed one can be cancelled (and refunded when paid online). */
export default function Bookings({ initialStatus, initialSearch = '' }: { initialStatus: string; initialSearch?: string }) {
  const { reloadKey, openVenue, openPerson } = useAdmin();
  const list = useAdminList<AdminBooking>(adminService.bookings, { status: initialStatus, search: initialSearch, reloadKey });
  const [cancelling, setCancelling] = useState<AdminBooking | null>(null);
  const { busy, run } = useAction();
  const now = useNow();

  return (
    <>
      <Toolbar list={list} placeholder="Entry code, player or venue" filters={FILTERS} />
      <ListCard list={list} columns={['Booking', 'Player', 'Venue', 'Game', 'Status', 'Amount', '']} empty="No bookings match.">
        {list.data.items.map((b) => {
          const who = b.user?.name || b.guestName || 'Guest';
          const cancellable = b.bookingStatus === 'CONFIRMED' && Date.parse(b.slot.endTimeUTC) > now;
          return (
            <tr key={b.id}>
              <td><strong>{b.bookingCode || '—'}</strong><small>Made {dateTime(b.createdAt)}</small></td>
              <td>{b.user ? <RecordLink onClick={() => openPerson(b.user!.id)}>{who}</RecordLink> : who}<small>{contactEmail(b.user?.email) || b.guestPhone || ''}</small></td>
              <td><RecordLink onClick={() => openVenue(b.turf.id)}>{b.turf.name}</RecordLink><small>{b.court.name}{b.bookingType === 'HALF' ? ' · Half court' : ''}</small></td>
              <td>{slotTime(b.slot.startTimeUTC, b.slot.endTimeUTC)}</td>
              <td>
                <div className={styles.pills}>
                  <StatusPill status={b.bookingStatus} />
                  {b.isOffline && <Pill tone="warn">Walk-in</Pill>}
                  {b.payment?.refund && <StatusPill status={b.payment.refund.status} kind="refund" />}
                </div>
              </td>
              <td className={styles.num}>{rupees(b.totalAmount)}</td>
              <td>{cancellable && <button type="button" className={styles.btnDangerGhost} onClick={() => setCancelling(b)}>Cancel</button>}</td>
            </tr>
          );
        })}
      </ListCard>
      {cancelling && (
        <Confirm
          title={`Cancel booking ${cancelling.bookingCode || ''}?`}
          danger
          busy={busy}
          confirmLabel="Cancel booking"
          onCancel={() => setCancelling(null)}
          message={<>
            <p>{cancelling.user?.name || cancelling.guestName || 'The player'} at {cancelling.turf.name}, {slotTime(cancelling.slot.startTimeUTC, cancelling.slot.endTimeUTC)}.</p>
            {cancelling.bookingGroup && <p><strong>This is a multi-slot booking: all its slots are cancelled together.</strong></p>}
            <p>{cancelling.isOffline ? 'It is a walk-in, so there is no online refund.' : 'Paid online bookings are refunded in full automatically (5–7 business days).'} The slot opens up for other players straight away.</p>
          </>}
          onConfirm={async () => {
            const done = await run(() => adminService.cancelBooking(cancelling.id), `Booking ${cancelling.bookingCode || ''} cancelled.`, 'Could not cancel this booking.');
            if (done !== undefined) setCancelling(null);
          }}
        />
      )}
    </>
  );
}
