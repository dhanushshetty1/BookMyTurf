import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, FileText, LogIn, Mail, MapPin, Phone, User } from 'lucide-react';
import type { MomentAction } from '../../components/booking/moments/MomentScreen';
import { APPLICATION_STORAGE_KEY, type OwnerApplicationView, type SavedApplication } from '../../utils/ownerApplication';
import ApplicationMoment from './ApplicationMoment';
import { ownerOnboardingService } from '../../services/ownerOnboardingService';
import { phoneInputProps, sanitizePhoneInput } from '../../utils/phone';
import { apiErrorMessage } from '../../utils/apiError';
import styles from '../Login/Login.module.css';

const EMPTY_FORM: SavedApplication['form'] = { name: '', email: '', phone: '', turfName: '', turfLocation: '', message: '' };

const readSaved = (): SavedApplication | null => {
  try {
    const entry = JSON.parse(localStorage.getItem(APPLICATION_STORAGE_KEY) || 'null');
    return entry?.id ? entry : null;
  } catch {
    return null;
  }
};

/**
 * Apply to list a venue. The browser keeps the application (its id and the form), so coming back
 * here shows where it stands: "In review", "You're in" or "Not this time"
 * (mobile/design/gate-and-account-moments 37–39). Same as the app's owner-apply screen.
 */
export default function OwnerApplication() {
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState<SavedApplication | null>(readSaved);
  const [application, setApplication] = useState<OwnerApplicationView | null>(null);
  const [showStatus, setShowStatus] = useState(false);
  const [checking, setChecking] = useState(false);

  const checkStatus = useCallback(async (entry: SavedApplication) => {
    setChecking(true);
    try {
      setApplication(await ownerOnboardingService.status(entry.id));
      setShowStatus(true);
    } catch (e) {
      if ((e as { response?: { status?: number } })?.response?.status === 404) {
        localStorage.removeItem(APPLICATION_STORAGE_KEY);
        setSaved(null);
      } else {
        setError(apiErrorMessage(e, 'Could not check your application. Try again.'));
      }
    } finally {
      setChecking(false);
    }
  }, []);

  // An application sent from this browser: show where it stands.
  const firstSaved = useRef(saved);
  useEffect(() => {
    if (firstSaved.current) void checkStatus(firstSaved.current);
  }, [checkStatus]);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setLoading(true); setError('');
    try {
      const { application: sent } = await ownerOnboardingService.apply({ ...form, message: form.message || undefined });
      const entry: SavedApplication = { id: sent.id, form };
      try { localStorage.setItem(APPLICATION_STORAGE_KEY, JSON.stringify(entry)); } catch { /* private mode */ }
      setSaved(entry);
      const now = new Date().toISOString();
      setApplication({
        id: sent.id, turfName: form.turfName.trim(), turfLocation: form.turfLocation.trim(), email: form.email.trim(),
        status: 'PENDING', reviewNote: null, createdAt: sent.createdAt || now, updatedAt: now, invitedAt: null, completedAt: null,
      });
      setShowStatus(true);
    } catch (e) { setError(apiErrorMessage(e, 'We could not submit the application. Please try again.')); }
    finally { setLoading(false); }
  };

  const close = () => setShowStatus(false);
  const actions = (app: OwnerApplicationView): { primary: MomentAction; secondary?: MomentAction[] } => {
    switch (app.status) {
      case 'REJECTED':
        return {
          primary: { label: 'Fix and reapply', icon: ArrowRight, onClick: () => { close(); if (saved) setForm(saved.form); } },
          secondary: [{ label: 'Not now', onClick: close }],
        };
      case 'INVITED':
        // The website opens registration from the emailed link only.
        return { primary: { label: 'Got it', onClick: close } };
      case 'COMPLETED':
        return { primary: { label: 'Log in', icon: LogIn, onClick: () => navigate('/login') } };
      default:
        return { primary: { label: 'Done', onClick: close } };
    }
  };

  // Waiting for a decision, or approved: no form, just where it stands.
  const sentAndOpen = application && application.status !== 'REJECTED';
  const submitted = Boolean(sentAndOpen);

  return <div className={styles.container} data-theme="light"><section className={styles.authShell}><div className={styles.formPanel}><div className={`${styles.card} ${styles.registerCard}`}>
    <div className={styles.header}><span className={styles.formBadge}>Turf owner</span><h1 className={styles.title}>{submitted ? 'Your application' : 'Apply to manage your turf'}</h1><p className={styles.subtitle}>{submitted ? 'Our platform team reviews every venue. If approved, we email you a secure link to create your owner account.' : 'Tell us about yourself and your venue. This request does not create an account or grant access.'}</p></div>
    {error && <div className={styles.errorAlert} role="alert">{error}</div>}
    {submitted && application ? <div className={styles.form}>
      <p className={styles.helperText}><strong>{application.turfName}</strong><br/>{application.turfLocation}</p>
      <button type="button" className={styles.submitButton} disabled={checking} onClick={() => saved && void checkStatus(saved)}><span>{checking ? 'Checking…' : 'Check status'}</span><FileText size={18}/></button>
    </div> : <form onSubmit={submit} className={styles.form}>
      {application?.status === 'REJECTED' && <p className={styles.helperText}>Not approved yet. Fix the details below and send it again. <button type="button" className={styles.helperLink} onClick={() => setShowStatus(true)}>See what to fix</button></p>}
      <div className={styles.inputGroup}><label htmlFor="owner-name">Your name</label><div className={styles.fieldShell}><User size={18} aria-hidden="true"/><input id="owner-name" autoComplete="name" minLength={2} maxLength={100} required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Full name"/></div></div>
      <div className={styles.inputGroup}><label htmlFor="owner-email">Email</label><div className={styles.fieldShell}><Mail size={18} aria-hidden="true"/><input id="owner-email" type="email" autoComplete="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="you@example.com"/></div></div>
      <div className={styles.inputGroup}><label htmlFor="owner-phone">Phone number</label><div className={styles.fieldShell}><Phone size={18} aria-hidden="true"/><input id="owner-phone" {...phoneInputProps} required value={form.phone} onChange={e => setForm({ ...form, phone: sanitizePhoneInput(e.target.value) })}/></div></div>
      <div className={styles.inputGroup}><label htmlFor="turf-name">Turf / business name</label><div className={styles.fieldShell}><Building2 size={18} aria-hidden="true"/><input id="turf-name" minLength={2} maxLength={150} required value={form.turfName} onChange={e => setForm({ ...form, turfName: e.target.value })} placeholder="Venue name"/></div></div>
      <div className={styles.inputGroup}><label htmlFor="turf-location">Turf location</label><div className={styles.fieldShell}><MapPin size={18} aria-hidden="true"/><input id="turf-location" minLength={2} maxLength={250} required value={form.turfLocation} onChange={e => setForm({ ...form, turfLocation: e.target.value })} placeholder="Area, city"/></div></div>
      <div className={styles.inputGroup}><label htmlFor="owner-message">More details (optional)</label><textarea id="owner-message" maxLength={1000} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="Anything that helps us review your request"/></div>
      <button type="submit" className={styles.submitButton} disabled={loading}><span>{loading ? 'Submitting…' : application?.status === 'REJECTED' ? 'Send again' : 'Submit application'}</span><ArrowRight size={18}/></button>
    </form>}
    <p className={styles.helperText}><Link to="/register" className={styles.helperLink}>Create a player account</Link> · <Link to="/login" className={styles.helperLink}>Log in</Link></p>
  </div></div></section>
    {application && showStatus && <ApplicationMoment application={application} onClose={close} {...actions(application)} />}
  </div>;
}
