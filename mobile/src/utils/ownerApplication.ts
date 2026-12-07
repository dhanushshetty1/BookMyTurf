/**
 * Where a venue owner's application stands, for its screens (design/gate-and-account-moments
 * 37–39): "In review", "You're in" (approved: finish registration from the emailed link) and
 * "Not this time" (with what to fix). The device that applied keeps the application's id to look
 * it up. The website has the same file (client/src/utils/ownerApplication.ts).
 */
import type { TrackStep } from './bookingMoments';

export type ApplicationStatus = 'PENDING' | 'INVITED' | 'REJECTED' | 'COMPLETED';

/** What the server says about an application (GET /owner-onboarding/applications/:id). */
export type OwnerApplicationView = {
  id: string;
  turfName: string;
  turfLocation: string;
  /** Partly hidden: "ra•••@gmail.com". */
  email: string;
  status: ApplicationStatus;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
  invitedAt: string | null;
  completedAt: string | null;
};

/** What the applying device keeps: the id, and the form to fill in again after a "Not this time". */
export type SavedApplication = {
  id: string;
  form: { name: string; email: string; phone: string; turfName: string; turfLocation: string; message: string };
};

export const APPLICATION_STORAGE_KEY = 'turfarena.ownerApplication';

/** A short reference to quote to support: "TA-1F3K92" from the id. */
export const applicationRef = (id: string) => `TA-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;

/**
 * The steps on the "In review" and "You're in" cards. `when` formats a date ("Today, 9:20 AM").
 * Registering marks the account as made; after that the venue still needs courts, slots and photos.
 */
export function applicationSteps(app: Pick<OwnerApplicationView, 'status' | 'createdAt' | 'invitedAt' | 'completedAt' | 'email'>, when: (iso: string) => string): TrackStep[] {
  if (app.status === 'PENDING') {
    return [
      { label: 'Submitted', detail: when(app.createdAt), state: 'done' },
      { label: 'Under review', detail: 'Our team checks every venue', state: 'now' },
      { label: 'Decision', detail: `We'll email you at ${app.email}`, state: 'next' },
    ];
  }
  const registered = app.status === 'COMPLETED';
  return [
    { label: 'Venue approved', detail: app.invitedAt ? when(app.invitedAt) : 'Approved by TurfArena', state: 'done' },
    {
      label: 'Create your owner account',
      detail: registered ? (app.completedAt ? when(app.completedAt) : 'Done') : 'From the link we emailed you',
      state: registered ? 'done' : 'now',
    },
    { label: 'Add courts and open slots', detail: 'Set prices and timings for each court', state: registered ? 'now' : 'next' },
    { label: 'Add venue photos', detail: 'Players book faster when they can see it', state: 'next' },
  ];
}

/** The review note as a list of things to fix (one per line, or the whole note). */
export const fixList = (note: string | null | undefined) => (note || '')
  .split(/\r?\n|;\s*/)
  .map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim())
  .filter(Boolean);
