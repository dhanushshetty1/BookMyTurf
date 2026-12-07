import { useEffect, useState, type FormEvent } from 'react';
import { useDispatch } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Lock } from 'lucide-react';
import { loginSuccess } from '../../features/auth/authSlice';
import { ownerOnboardingService } from '../../services/ownerOnboardingService';
import styles from '../Login/Login.module.css';
import { apiErrorMessage } from '../../utils/apiError';
import ApplicationMoment from './ApplicationMoment';

type Invitation = {
  id: string; name: string; email: string; phone: string; turfName: string; turfLocation: string; requiresPassword: boolean;
  createdAt: string; invitedAt: string | null;
};

export default function OwnerRegistration() {
  const [searchParams] = useSearchParams();
  const [token] = useState(() => searchParams.get('token') || '');
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState(() => token ? '' : 'This registration link is missing its invitation token.');
  const [loading, setLoading] = useState(Boolean(token));
  // "You're in" (design 38) opens over the form when the invitation checks out.
  const [welcomed, setWelcomed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  useEffect(() => {
    if (token) window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.hash}`);
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    ownerOnboardingService.invitationDetails(token).then(data => { if (active) setInvitation(data); })
      .catch(e => { if (active) setError(apiErrorMessage(e, 'This registration link is invalid or expired.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    if (invitation?.requiresPassword && password !== confirmPassword) { setError('Passwords do not match.'); return; }
    setSubmitting(true);
    try {
      const account = await ownerOnboardingService.completeRegistration(token, invitation?.requiresPassword ? password : undefined);
      dispatch(loginSuccess(account));
      navigate('/owner', { replace: true });
    } catch (e) { setError(apiErrorMessage(e, 'Registration could not be completed. Ask the platform team to send a new link.')); }
    finally { setSubmitting(false); }
  };

  return <div className={styles.container} data-theme="light"><section className={styles.authShell}><div className={styles.formPanel}><div className={`${styles.card} ${styles.registerCard}`}>
    <div className={styles.header}><span className={styles.formBadge}>Owner invitation</span><h1 className={styles.title}>Finish creating your account</h1><p className={styles.subtitle}>{invitation ? `${invitation.turfName} · ${invitation.turfLocation}` : 'Use the secure link sent to your email to set your account password.'}</p></div>
    {error && <div className={styles.errorAlert} role="alert">{error}</div>}
    {loading ? <p className={styles.helperText}>Checking your invitation…</p> : invitation ? <>
      <div className={styles.helperText}><strong>{invitation.name}</strong><br/>{invitation.email}<br/>{invitation.phone}</div>
      <form onSubmit={submit} className={styles.form}>
        {invitation.requiresPassword ? <>
          <div className={styles.inputGroup}><label htmlFor="owner-password">Create password</label><div className={styles.fieldShell}><Lock size={18} aria-hidden="true"/><input id="owner-password" type="password" autoComplete="new-password" minLength={8} maxLength={64} required value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters"/></div></div>
          <div className={styles.inputGroup}><label htmlFor="owner-confirm-password">Confirm password</label><div className={styles.fieldShell}><Lock size={18} aria-hidden="true"/><input id="owner-confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={64} required value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Enter it again"/></div></div>
        </> : <p className={styles.helperText}>This invitation upgrades your existing player account. Your current password will stay the same.</p>}
        <button type="submit" className={styles.submitButton} disabled={submitting}><span>{submitting ? 'Creating account…' : invitation.requiresPassword ? 'Create owner account' : 'Accept invitation'}</span><ArrowRight size={18}/></button>
      </form>
    </> : <p className={styles.helperText}>Ask the platform team to review your application and send a fresh registration link.</p>}
    <p className={styles.helperText}><Link to="/login" className={styles.helperLink}>Return to login</Link></p>
  </div></div></section>
    {invitation && !welcomed && (
      <ApplicationMoment
        application={{ ...invitation, status: 'INVITED', reviewNote: null, updatedAt: invitation.invitedAt || invitation.createdAt, completedAt: null }}
        onClose={() => setWelcomed(true)}
        primary={{ label: 'Finish registration', icon: ArrowRight, onClick: () => setWelcomed(true) }}
        secondary={[{ label: "I'll do it later", onClick: () => navigate('/') }]}
      />
    )}
  </div>;
}
