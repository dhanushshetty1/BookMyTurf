import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  Building2, Check, Clock, Copy, Edit2, Eye, EyeOff, KeyRound, LogOut, Mail, MapPin, Phone, Save, Share2, ShieldCheck,
} from 'lucide-react';
import type { RootState } from '../../../store';
import { loginSuccess } from '../../../features/auth/authSlice';
import { authService, type UserProfile } from '../../../services/authService';
import { bookingService } from '../../../services/bookingService';
import { apiErrorMessage } from '../../../utils/apiError';
import { formatTime } from '../../../utils/formatTime';
import { rupees } from '../../../utils/money';
import { isValidPhone, PHONE_ERROR, phoneInputProps, sanitizePhoneInput } from '../../../utils/phone';
import styles from './OwnerProfile.module.css';
import type { Turf } from '../../../types/venue';
import { showPasswordChanged } from '../../../components/account/AccountMoments';

interface OwnerProfileProps {
  /** The owner's turf (from the dashboard), or null before one is registered. */
  turf: Turf | null;
  onEditFacility: () => void;
  onLogout: () => void;
}

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';
const monthYear = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');
const statusLabel: Record<string, string> = { ACTIVE: 'Open for bookings', INACTIVE: 'Hidden from players', MAINTENANCE: 'Under maintenance' };

/** The owner's own profile: account details, password, their venue and a link to share it. */
const OwnerProfile: React.FC<OwnerProfileProps> = ({ turf, onEditFacility, onLogout }) => {
  const user = useSelector((state: RootState) => state.auth.user);
  const dispatch = useDispatch();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [week, setWeek] = useState<{ games: number; revenue: number } | null>(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let alive = true;
    authService.getProfile()
      .then((p) => { if (alive) setProfile(p); })
      .catch((err) => { if (alive) setLoadError(apiErrorMessage(err, 'Could not load your profile. Please refresh the page.')); });
    // The week summary is a bonus; the page works without it.
    bookingService.getOwnerOverview().then((o) => { if (alive) setWeek(o.week); }, () => undefined);
    return () => { alive = false; };
  }, []);

  const onProfileSaved = (next: UserProfile) => {
    setProfile(next);
    // The name shows across the dashboard; keep the saved session in step.
    if (user && next.name !== user.name) dispatch(loginSuccess({ ...user, name: next.name }));
  };

  if (!profile) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Profile</h1>
        {loadError ? <p className={styles.error} role="alert">{loadError}</p> : <p className={styles.muted}>Loading your profile…</p>}
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header>
        <p className={styles.eyebrow}>Owner</p>
        <h1 className={styles.title}>Profile</h1>
      </header>

      <section className={styles.identity}>
        <div className={styles.avatar} aria-hidden="true">{initials(profile.name)}</div>
        <div className={styles.identityText}>
          <h2>{profile.name}</h2>
          <p><Mail size={14} /> {profile.email}</p>
          {profile.phone && <p><Phone size={14} /> {profile.phone}</p>}
          {profile.createdAt && <span className={styles.since}>Owner since {monthYear(profile.createdAt)}</span>}
        </div>
        <dl className={styles.glance}>
          <div><dt>Courts</dt><dd>{turf?.courts?.length ?? 0}</dd></div>
          <div><dt>Games (7 days)</dt><dd>{week ? week.games : '–'}</dd></div>
          <div><dt>Earned (7 days)</dt><dd>{week ? rupees(week.revenue) : '–'}</dd></div>
        </dl>
      </section>

      <div className={styles.columns}>
        <div className={styles.column}>
          <DetailsForm profile={profile} onSaved={onProfileSaved} />
          <PasswordForm />
        </div>
        <div className={styles.column}>
          <VenueCard turf={turf} onEdit={onEditFacility} />
          <section className={styles.card}>
            <h3 className={styles.cardTitle}>Session</h3>
            <button type="button" className={styles.secondaryBtn} onClick={onLogout}><LogOut size={16} /> Log out</button>
            <p className={styles.note}>
              <ShieldCheck size={16} />
              Owner accounts are closed by the TurfArena team, so your players’ upcoming bookings are taken care of first.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};

/** Name and phone; the email is fixed (it is how the owner signs in). */
const DetailsForm: React.FC<{ profile: UserProfile; onSaved: (profile: UserProfile) => void }> = ({ profile, onSaved }) => {
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const changed = name.trim() !== profile.name || phone !== (profile.phone || '');

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) { setMessage({ tone: 'error', text: 'Name must be at least 2 characters.' }); return; }
    // A saved phone can be changed but not removed (players' booking messages use it).
    if ((phone || profile.phone) && !isValidPhone(phone)) { setMessage({ tone: 'error', text: PHONE_ERROR }); return; }
    setSaving(true);
    setMessage(null);
    try {
      const next = await authService.updateProfile({ name: name.trim(), ...(phone ? { phone } : {}) });
      onSaved(next);
      setMessage({ tone: 'ok', text: 'Profile saved.' });
    } catch (err) {
      setMessage({ tone: 'error', text: apiErrorMessage(err, 'Could not save your profile. Please try again.') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className={styles.card} onSubmit={save}>
      <h3 className={styles.cardTitle}>Your details</h3>
      <label className={styles.field}>
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" required />
      </label>
      <label className={styles.field}>
        <span>Phone</span>
        <input {...phoneInputProps} value={phone} onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))} required={false} minLength={undefined} />
      </label>
      <label className={styles.field}>
        <span>Email</span>
        <input value={profile.email} readOnly aria-readonly="true" className={styles.readOnly} />
        <small>Your email is how you sign in, so it can’t be changed here.</small>
      </label>
      {message && <p className={message.tone === 'ok' ? styles.ok : styles.error} role={message.tone === 'ok' ? 'status' : 'alert'}>{message.text}</p>}
      <button type="submit" className={styles.primaryBtn} disabled={saving || !changed}>
        <Save size={16} /> {saving ? 'Saving…' : 'Save details'}
      </button>
    </form>
  );
};

const PasswordForm: React.FC = () => {
  const user = useSelector((state: RootState) => state.auth.user);
  const dispatch = useDispatch();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    // Same rules as the server, checked here first for a quicker answer.
    const problem = !current ? 'Enter your current password.'
      : next.length < 8 ? 'Your new password must be at least 8 characters.'
        : next.length > 64 ? 'Your new password must be at most 64 characters.'
          : next === current ? 'Choose a password different from the current one.'
            : next !== confirm ? 'The new passwords don’t match.'
              : '';
    if (problem) { setMessage({ tone: 'error', text: problem }); return; }
    setSaving(true);
    setMessage(null);
    try {
      const { token } = await authService.changePassword({ currentPassword: current, newPassword: next });
      // Other devices are now signed out; this one carries on with the new token.
      if (user && token) dispatch(loginSuccess({ ...user, token }));
      setCurrent(''); setNext(''); setConfirm('');
      showPasswordChanged('change');
    } catch (err) {
      setMessage({ tone: 'error', text: apiErrorMessage(err, 'Could not change your password. Please try again.') });
    } finally {
      setSaving(false);
    }
  };

  const inputType = show ? 'text' : 'password';
  return (
    <form className={styles.card} onSubmit={save}>
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>Change password</h3>
        <button type="button" className={styles.linkBtn} onClick={() => setShow((s) => !s)} aria-pressed={show}>
          {show ? <EyeOff size={14} /> : <Eye size={14} />} {show ? 'Hide' : 'Show'}
        </button>
      </div>
      <label className={styles.field}>
        <span>Current password</span>
        <input type={inputType} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" maxLength={128} />
      </label>
      <label className={styles.field}>
        <span>New password</span>
        <input type={inputType} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" maxLength={64} />
        <small>At least 8 characters.</small>
      </label>
      <label className={styles.field}>
        <span>Confirm new password</span>
        <input type={inputType} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" maxLength={64} />
      </label>
      {message && <p className={message.tone === 'ok' ? styles.ok : styles.error} role={message.tone === 'ok' ? 'status' : 'alert'}>{message.text}</p>}
      <button type="submit" className={styles.primaryBtn} disabled={saving || !current || !next || !confirm}>
        <KeyRound size={16} /> {saving ? 'Changing…' : 'Change password'}
      </button>
    </form>
  );
};

/** The owner's venue at a glance, with edit and a booking link to share with players. */
const VenueCard: React.FC<{ turf: Turf | null; onEdit: () => void }> = ({ turf, onEdit }) => {
  const [copied, setCopied] = useState(false);
  if (!turf) {
    return (
      <section className={styles.card}>
        <h3 className={styles.cardTitle}>Your venue</h3>
        <p className={styles.muted}>You haven’t registered a turf yet.</p>
        <button type="button" className={styles.primaryBtn} onClick={onEdit}><Building2 size={16} /> Register turf</button>
      </section>
    );
  }

  const link = `${window.location.origin}/turfs/${turf.id}`;
  // Phones and some browsers can share to WhatsApp etc.; elsewhere the link is copied.
  const canShare = typeof navigator.share === 'function';
  const share = async () => {
    const text = `Book a slot at ${turf.name}${turf.location ? `, ${turf.location}` : ''} on TurfArena.`;
    if (canShare) {
      try { await navigator.share({ title: turf.name, text, url: link }); return; } catch { /* closed or unsupported: fall back to copying */ }
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copy this link', link);
    }
  };

  return (
    <section className={styles.card}>
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>Your venue</h3>
        <span className={`${styles.status} ${turf.status === 'ACTIVE' ? styles.statusOn : styles.statusOff}`}>{statusLabel[turf.status] || turf.status}</span>
      </div>
      <p className={styles.venueName}>{turf.name}</p>
      <ul className={styles.venueLines}>
        <li><MapPin size={14} /> {turf.address || turf.location}</li>
        {turf.openingTime && turf.closingTime && <li><Clock size={14} /> {formatTime(turf.openingTime)} – {formatTime(turf.closingTime)}</li>}
        {turf.contactNumber && <li><Phone size={14} /> {turf.contactNumber}</li>}
      </ul>
      <div className={styles.linkBox}>
        <span>Booking link for players</span>
        <code>{link}</code>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.primaryBtn} onClick={() => void share()}>
          {copied ? <Check size={16} /> : canShare ? <Share2 size={16} /> : <Copy size={16} />}
          {copied ? 'Link copied' : canShare ? 'Share link' : 'Copy link'}
        </button>
        <button type="button" className={styles.secondaryBtn} onClick={onEdit}><Edit2 size={16} /> Edit facility</button>
      </div>
    </section>
  );
};

export default OwnerProfile;
