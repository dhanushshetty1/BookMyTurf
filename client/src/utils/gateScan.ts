/**
 * What the gate screens say after a pass is scanned or typed (design/gate-and-account-moments
 * 29–32): "Checked in", "Already in", "Too early" or "Not valid", with the words for the card.
 * The app has the same file (mobile/src/utils/gateScan.ts).
 */
import { formatDayLabel } from './formatDate';
import { formatTime } from './formatTime';

/** A pass the venue let in (the server's check-in answer). */
export type GatePass = {
  code: string;
  alreadyCheckedIn: boolean;
  checkedInAt: string;
  name: string;
  courts: string[];
  bookingType: 'FULL' | 'HALF';
  startTimeUTC: string;
  endTimeUTC: string;
};

/** A pass the server refused: its reason code and what it found. */
export type GateRefusal = {
  code: string;
  message: string;
  details: {
    code?: string;
    name?: string;
    turfName?: string;
    courts?: string[];
    bookingType?: 'FULL' | 'HALF';
    startTimeUTC?: string;
    endTimeUTC?: string;
    cancelledBy?: 'PLAYER' | 'VENUE' | 'ADMIN' | 'SYSTEM' | null;
    opensAt?: string;
    canAllowEarly?: boolean;
  };
};

export type GateScan = { pass: GatePass; refusal?: undefined } | { refusal: GateRefusal; pass?: undefined };

export type GateState = 'in' | 'again' | 'early' | 'invalid';

export const gateState = (scan: GateScan): GateState => (scan.pass
  ? scan.pass.alreadyCheckedIn ? 'again' : 'in'
  : scan.refusal.code === 'TOO_EARLY' ? 'early' : 'invalid');

/** "Pitch 2", "Pitch 2, Pitch 3 · Half court". */
export const gateCourts = (courts: string[] | undefined, bookingType?: 'FULL' | 'HALF') => `${courts?.join(', ') || 'Court'}${bookingType === 'HALF' ? ' · Half court' : ''}`;

/** "7:00 PM–8:00 PM". */
export const gateTimes = (start?: string, end?: string) => (start ? `${formatTime(start)}${end ? `–${formatTime(end)}` : ''}` : '');

/** "in 38 min", "in 1 h 5 min", "now". */
export const gateWait = (until: string | undefined, now: number) => {
  if (!until) return '';
  const minutes = Math.ceil((Date.parse(until) - now) / 60_000);
  if (minutes <= 0) return 'now';
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `in ${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
};

/** "7 min ago", "just now". */
export const gateAgo = (at: string, now: number) => {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min ago`;
};

const CANCELLED_BY = { PLAYER: 'by the player', VENUE: 'by your venue', ADMIN: 'by TurfArena', SYSTEM: 'automatically' } as const;

/** "Not valid": a short reason in the status colour and a line under it. */
export const gateReason = (refusal: GateRefusal): { title: string; line: string } => {
  const d = refusal.details || {};
  const game = [gateCourts(d.courts, d.bookingType), d.startTimeUTC ? `${formatDayLabel(d.startTimeUTC)}, ${gateTimes(d.startTimeUTC, d.endTimeUTC)}` : '']
    .filter(Boolean).join(' · ');
  switch (refusal.code) {
    case 'CANCELLED':
      return { title: 'Booking cancelled', line: `Cancelled ${CANCELLED_BY[d.cancelledBy || 'PLAYER'] || ''}${d.startTimeUTC ? ` · was for ${game}` : ''}` };
    case 'NOT_PAID':
      return { title: 'Not paid', line: 'The payment for this booking didn\'t go through.' };
    case 'FINISHED':
      return { title: 'Game already over', line: game || 'This pass was for an earlier game.' };
    case 'OTHER_VENUE':
      return { title: 'Booked for another venue', line: 'This pass is for a game somewhere else.' };
    case 'NOT_FOUND':
      return { title: 'Code not found', line: 'No booking has this code. Check it with the player.' };
    default:
      return { title: 'Can\'t check in', line: refusal.message };
  }
};

/** A refusal from an API error, or null when the error isn't one (no connection, say). */
export const gateRefusalFrom = (data: unknown, fallbackCode: string): GateRefusal | null => {
  const reply = data as { code?: unknown; message?: string; details?: GateRefusal['details'] } | null | undefined;
  if (!reply || typeof reply.code !== 'string') return null;
  return { code: reply.code, message: reply.message || '', details: { code: fallbackCode, ...(reply.details || {}) } };
};
