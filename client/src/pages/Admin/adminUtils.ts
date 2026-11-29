/** Formatting and labels for the admin dashboard. Times are always India time. */
import type { Role } from './adminTypes';

const IST = 'Asia/Kolkata';

const thisYear = () => new Date().toLocaleDateString('en-IN', { year: 'numeric', timeZone: IST });

/** "29 Nov, 5:30 pm" (with the year when it isn't this year). */
export const dateTime = (iso?: string | null) => {
  if (!iso) return '—';
  const date = new Date(iso);
  const year = date.toLocaleDateString('en-IN', { year: 'numeric', timeZone: IST });
  return date.toLocaleString('en-IN', { day: 'numeric', month: 'short', ...(year !== thisYear() ? { year: 'numeric' } : {}), hour: 'numeric', minute: '2-digit', timeZone: IST });
};

/** "29 Nov 2026" */
export const dateOnly = (iso?: string | null) => (iso
  ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: IST })
  : '—');

/** "Sun 29 Nov, 6:30–7:30 pm" for a slot. */
export const slotTime = (startIso: string, endIso: string) => {
  const day = new Date(startIso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: IST });
  const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: IST });
  return `${day}, ${time(startIso)}–${time(endIso)}`;
};

/** "2 min ago", "3 hr ago", else the date. */
export const ago = (iso: string, now = Date.now()) => {
  const minutes = Math.round((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} hr ago`;
  return dateOnly(iso);
};

export const plural = (count: number, word: string, many = `${word}s`) => `${count.toLocaleString('en-IN')} ${count === 1 ? word : many}`;

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'muted';

/** Plain-language label and colour for each status the admin sees. */
const STATUS: Record<string, [string, Tone]> = {
  // bookings
  CONFIRMED: ['Confirmed', 'good'], PENDING: ['Awaiting payment', 'info'], CANCELLED: ['Cancelled', 'muted'],
  // payments
  SUCCESS: ['Paid', 'good'], FAILED: ['Failed', 'bad'],
  // refunds
  PROCESSED: ['Refunded', 'good'], PROCESSING: ['Refunding', 'info'], RECONCILIATION_REQUIRED: ['Needs help', 'bad'],
  // venues and courts
  ACTIVE: ['Open', 'good'], INACTIVE: ['Hidden', 'muted'], MAINTENANCE: ['Maintenance', 'warn'],
  // owner requests
  INVITING: ['Sending invite', 'info'], INVITED: ['Invited', 'info'], REJECTED: ['Rejected', 'muted'], COMPLETED: ['Owner now', 'good'],
};

export const statusLabel = (status: string, kind?: 'refund' | 'request' | 'payment') => {
  if (kind === 'refund' && status === 'PENDING') return ['Refund queued', 'info'] as const;
  if (kind === 'refund' && status === 'FAILED') return ['Refund failed', 'bad'] as const;
  if (kind === 'request' && status === 'PENDING') return ['Waiting', 'warn'] as const;
  if (kind === 'payment' && status === 'PENDING') return ['Not paid yet', 'info'] as const;
  const [label, tone] = STATUS[status] || [status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' '), 'muted' as Tone];
  return [label, tone] as const;
};

export const ROLE_LABELS: Record<Role, string> = { USER: 'Player', OWNER: 'Owner', ADMIN: 'Staff admin', SUPER_ADMIN: 'Super admin' };

/** Deleted accounts keep a scrambled placeholder email; show nothing for it. */
export const contactEmail = (email?: string | null) => (email && !email.endsWith('@deleted.invalid') ? email : '');

export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';
