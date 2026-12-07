import { useCallback, useEffect, useState } from 'react';
import { MapPin, Phone } from 'lucide-react';
import { adminService } from '../../../services/adminService';
import { apiErrorMessage } from '../../../utils/apiError';
import { rupees, sportLabel } from '../../../utils/money';
import { cssImageUrl } from '../../../utils/imageUrl';
import type { Venue, VenueDetail } from '../adminTypes';
import { contactEmail, dateOnly, plural, slotTime } from '../adminUtils';
import { useAdminList } from '../useAdminList';
import {
  Confirm, Drawer, Fact, ListCard, PanelTitle, Pill, RecordLink, StatusPill, Toolbar, useAction, useAdmin,
} from '../parts';
import { ActivityList } from './Activity';
import styles from '../Admin.module.css';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'ACTIVE', label: 'Open' },
  { value: 'MAINTENANCE', label: 'Maintenance' },
  { value: 'INACTIVE', label: 'Hidden' },
  { value: 'NO_SLOTS', label: 'No slots' },
];

export default function Venues({ initialStatus, initialSearch = '' }: { initialStatus: string; initialSearch?: string }) {
  const { reloadKey, openVenue, openPerson } = useAdmin();
  const list = useAdminList<Venue>(adminService.turfs, { status: initialStatus, search: initialSearch, reloadKey });
  return (
    <>
      <Toolbar list={list} placeholder="Venue, area or owner" filters={FILTERS} />
      <ListCard list={list} columns={['Venue', 'Owner', 'Status', 'Courts', 'Bookings', 'Added']} empty={list.status === 'NO_SLOTS' ? 'Every open venue has slots players can book.' : 'No venues match.'}>
        {list.data.items.map((v) => (
          <tr key={v.id} className={styles.clickRow} onClick={() => openVenue(v.id)}>
            <td>
              <div className={styles.cellMain}>
                <span className={styles.thumb} style={{ backgroundImage: v.images?.[0] ? cssImageUrl(v.images[0]) : undefined }} aria-hidden="true" />
                <div><strong>{v.name}</strong><small>{v.address || v.location}</small></div>
              </div>
            </td>
            <td><RecordLink onClick={() => openPerson(v.owner.id)}>{v.owner.name}</RecordLink><small>{contactEmail(v.owner.email) || 'Account deleted'}{contactEmail(v.owner.email) && !v.owner.isActive ? ' · suspended' : ''}</small></td>
            <td><StatusPill status={v.status} /></td>
            <td>{v._count.courts}</td>
            <td>{v._count.bookings.toLocaleString('en-IN')}</td>
            <td>{dateOnly(v.createdAt)}</td>
          </tr>
        ))}
      </ListCard>
    </>
  );
}

type TurfStatus = 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
const STATUS_CHOICES: { value: TurfStatus; label: string; effect: string }[] = [
  { value: 'ACTIVE', label: 'Open', effect: 'Players can find and book it again.' },
  { value: 'MAINTENANCE', label: 'Maintenance', effect: 'Players see it is under maintenance and can’t book it. Existing bookings stay.' },
  { value: 'INACTIVE', label: 'Hidden', effect: 'It disappears from the player app and website. Existing bookings stay.' },
];

/** One venue in the side panel: status, owner, courts, numbers, recent bookings, admin changes. */
export function VenueDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { isSuper, reloadKey, openPerson } = useAdmin();
  const [venue, setVenue] = useState<VenueDetail | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<TurfStatus | null>(null);
  const { busy, run } = useAction();

  const load = useCallback(async () => {
    try { setVenue(await adminService.turf(id)); setError(''); }
    catch (err) { setError(apiErrorMessage(err, 'Could not load this venue.')); }
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey]);

  const choice = STATUS_CHOICES.find((c) => c.value === pending);
  const lastSlot = (iso: string | null) => (iso ? `Slots until ${dateOnly(iso)}` : 'No upcoming slots');

  return (
    <Drawer
      title={venue?.name || 'Venue'}
      eyebrow={venue ? <><StatusPill status={venue.status} /> <span>Added {dateOnly(venue.createdAt)}</span></> : 'Loading…'}
      onClose={onClose}
      actions={venue && isSuper ? (
        <div className={styles.segment} role="radiogroup" aria-label="Venue status">
          {STATUS_CHOICES.map((c) => (
            <button key={c.value} type="button" role="radio" aria-checked={venue.status === c.value} disabled={busy} onClick={() => venue.status !== c.value && setPending(c.value)}>{c.label}</button>
          ))}
        </div>
      ) : undefined}
    >
      {error && <div className={styles.inlineError} role="alert">{error} <button type="button" onClick={() => void load()}>Try again</button></div>}
      {venue && (
        <>
          <div className={styles.facts}>
            <Fact label="Upcoming games">{venue.stats.upcomingGames.toLocaleString('en-IN')}</Fact>
            <Fact label="Games, last 30 days">{venue.stats.games30Days.toLocaleString('en-IN')}</Fact>
            <Fact label="Value, last 30 days">{rupees(venue.stats.value30Days)}</Fact>
          </div>

          <div className={styles.block}>
            <PanelTitle>Venue</PanelTitle>
            <p className={styles.line}><MapPin size={14} /> {venue.address || venue.location}</p>
            {venue.contactNumber && <p className={styles.line}><Phone size={14} /> {venue.contactNumber}</p>}
            {venue.openingTime && venue.closingTime && <p className={styles.muted}>Open {venue.openingTime}–{venue.closingTime}</p>}
          </div>

          <div className={styles.block}>
            <PanelTitle>Owner</PanelTitle>
            <RecordLink onClick={() => openPerson(venue.owner.id)}>{venue.owner.name}</RecordLink>
            <p className={styles.muted}>{venue.owner.email}{venue.owner.phone ? ` · ${venue.owner.phone}` : ''}{!venue.owner.isActive ? ' · account suspended' : ''}</p>
          </div>

          <div className={styles.block}>
            <PanelTitle>{plural(venue.courts.length, 'court')}</PanelTitle>
            {venue.courts.length === 0 ? <p className={styles.muted}>No courts yet.</p> : (
              <ul className={styles.rows}>
                {venue.courts.map((court) => {
                  const set = venue.courtSets.find((s) => s.id === court.courtSetId);
                  const open = court.status === 'ACTIVE';
                  return (
                    <li key={court.id}>
                      <div>
                        <strong>{set ? `${set.name} · ${court.name}` : court.name}</strong>
                        <small>{sportLabel(court.type)} · {rupees(court.pricePerHour)}/hr · {lastSlot(court.lastSlotAt)}</small>
                      </div>
                      {isSuper ? (
                        <label className={styles.switch}>
                          <span>{open ? 'Open' : 'Paused'}</span>
                          <input
                            type="checkbox"
                            checked={open}
                            disabled={busy}
                            aria-label={`${open ? 'Pause' : 'Reopen'} ${court.name}`}
                            onChange={() => void run(() => adminService.setCourtStatus(court.id, open ? 'INACTIVE' : 'ACTIVE'), `${court.name} ${open ? 'paused' : 'reopened'}.`)}
                          />
                        </label>
                      ) : <Pill tone={open ? 'good' : 'muted'}>{open ? 'Open' : 'Paused'}</Pill>}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className={styles.block}>
            <PanelTitle>Recent bookings</PanelTitle>
            {venue.bookings.length === 0 ? <p className={styles.muted}>No bookings yet.</p> : (
              <ul className={styles.rows}>
                {venue.bookings.map((b) => (
                  <li key={b.id}>
                    <div>
                      <strong>{b.user ? <RecordLink onClick={() => openPerson(b.user!.id)}>{b.user.name}</RecordLink> : b.guestName || 'Walk-in'}</strong>
                      <small>{b.court.name} · {slotTime(b.slot.startTimeUTC, b.slot.endTimeUTC)}{b.bookingCode ? ` · ${b.bookingCode}` : ''}</small>
                    </div>
                    <div className={styles.rowEnd}><span>{rupees(b.totalAmount)}</span><StatusPill status={b.bookingStatus} /></div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {venue.activity.length > 0 && (
            <div className={styles.block}>
              <PanelTitle>Admin changes</PanelTitle>
              <ActivityList items={venue.activity} />
            </div>
          )}
        </>
      )}

      {pending && venue && choice && (
        <Confirm
          title={`${choice.label === 'Open' ? 'Reopen' : choice.label === 'Hidden' ? 'Hide' : 'Put under maintenance'}: ${venue.name}?`}
          message={<><p>{choice.effect}</p><p className={styles.muted}>The owner sees the change on their dashboard. The change is recorded in the activity log.</p></>}
          confirmLabel={choice.value === 'ACTIVE' ? 'Reopen venue' : choice.value === 'INACTIVE' ? 'Hide venue' : 'Mark under maintenance'}
          danger={choice.value !== 'ACTIVE'}
          busy={busy}
          onCancel={() => setPending(null)}
          onConfirm={async () => {
            const done = await run(() => adminService.setTurfStatus(venue.id, choice.value), `${venue.name} is now ${choice.label.toLowerCase()}.`);
            if (done !== undefined) setPending(null);
          }}
        />
      )}
    </Drawer>
  );
}
