import { adminService } from '../../../services/adminService';
import type { ActivityEntry } from '../adminTypes';
import { ago, dateTime, initials } from '../adminUtils';
import { useAdminList } from '../useAdminList';
import { ListCard, Toolbar, useAdmin } from '../parts';
import styles from '../Admin.module.css';

const FILTERS = [
  { value: '', label: 'Everything' },
  { value: 'VENUE', label: 'Venues' },
  { value: 'ACCOUNT', label: 'People' },
  { value: 'BOOKING', label: 'Bookings' },
  { value: 'REFUND', label: 'Refunds' },
  { value: 'OWNER_REQUEST', label: 'Owner requests' },
  { value: 'SETTINGS', label: 'Settings' },
];

/** Every change made from the admin dashboard, newest first. */
export default function Activity({ initialSearch = '' }: { initialSearch?: string }) {
  const { reloadKey } = useAdmin();
  const list = useAdminList<ActivityEntry>(adminService.activity, { search: initialSearch, reloadKey });
  return (
    <>
      <Toolbar list={list} placeholder="What changed or who did it" filters={FILTERS} />
      <ListCard list={list} columns={['When', 'Admin', 'What changed']} empty="No admin changes yet.">
        {list.data.items.map((a) => (
          <tr key={a.id}>
            <td title={dateTime(a.createdAt)}><strong>{ago(a.createdAt)}</strong><small>{dateTime(a.createdAt)}</small></td>
            <td><div className={styles.cellMain}><span className={styles.avatar} aria-hidden="true">{initials(a.actorName)}</span>{a.actorName}</div></td>
            <td>{a.summary}{typeof a.details?.note === 'string' && <small>Note: {a.details.note}</small>}</td>
          </tr>
        ))}
      </ListCard>
    </>
  );
}

/** A short history inside a venue or person panel. */
export const ActivityList = ({ items }: { items: ActivityEntry[] }) => (
  <ul className={styles.timeline}>
    {items.map((a) => (
      <li key={a.id}><span>{a.summary}</span><small>{a.actorName} · {dateTime(a.createdAt)}</small></li>
    ))}
  </ul>
);
