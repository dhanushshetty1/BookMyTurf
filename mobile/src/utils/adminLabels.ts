/**
 * Plain-language labels for the admin screens. Same wording as the website's admin dashboard
 * (client/src/pages/Admin/adminUtils.ts).
 */

export type AdminTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export type AdminRole = 'USER' | 'OWNER' | 'ADMIN' | 'SUPER_ADMIN';

const STATUS: Record<string, [string, AdminTone]> = {
  CONFIRMED: ['Confirmed', 'success'], PENDING: ['Awaiting payment', 'info'], CANCELLED: ['Cancelled', 'neutral'],
  SUCCESS: ['Paid', 'success'], FAILED: ['Failed', 'danger'],
  PROCESSED: ['Refunded', 'success'], PROCESSING: ['Refunding', 'info'], RECONCILIATION_REQUIRED: ['Needs help', 'danger'],
  ACTIVE: ['Open', 'success'], INACTIVE: ['Hidden', 'neutral'], MAINTENANCE: ['Maintenance', 'warning'],
  INVITING: ['Sending invite', 'info'], INVITED: ['Invited', 'info'], REJECTED: ['Rejected', 'neutral'], COMPLETED: ['Owner now', 'success'],
};

/** Label and tone for a status; `kind` picks the wording where one status means different things. */
export function statusLabel(status: string, kind?: 'refund' | 'request' | 'payment'): [string, AdminTone] {
  if (kind === 'refund' && status === 'PENDING') return ['Refund queued', 'info'];
  if (kind === 'refund' && status === 'FAILED') return ['Refund failed', 'danger'];
  if (kind === 'request' && status === 'PENDING') return ['Waiting', 'warning'];
  if (kind === 'payment' && status === 'PENDING') return ['Not paid yet', 'info'];
  return STATUS[status] || [status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' '), 'neutral'];
}

export const ROLE_LABELS: Record<AdminRole, string> = { USER: 'Player', OWNER: 'Owner', ADMIN: 'Staff admin', SUPER_ADMIN: 'Super admin' };

/** Deleted accounts keep a scrambled placeholder email; show nothing for it. */
export const contactEmail = (email?: string | null) => (email && !email.endsWith('@deleted.invalid') ? email : '');

export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';

/** "2 min ago", "3 hr ago", "4 days ago". */
export function ago(iso: string, now: number): string {
  const minutes = Math.round((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} hr ago`;
  const days = Math.round(minutes / (24 * 60));
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

/** What is wrong with a typed platform setting value, or null when it is fine. */
export function settingProblem(raw: string, s: { min: number; max: number; step: number }): string | null {
  const value = Number(raw.trim());
  if (raw.trim() === '' || !Number.isFinite(value)) return 'Enter a number.';
  if (value < s.min || value > s.max) return `Between ${s.min} and ${s.max}.`;
  if (s.step >= 1 && !Number.isInteger(value)) return 'Whole numbers only.';
  return null;
}
