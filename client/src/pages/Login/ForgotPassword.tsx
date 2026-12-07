import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, KeyRound, Lock, Mail } from 'lucide-react';
import { loginSuccess } from '../../features/auth/authSlice';
import { authService } from '../../services/authService';
import { apiErrorMessage } from '../../utils/apiError';
import { homePathFor } from './homePath';
import styles from './Login.module.css';
import { showPasswordChanged } from '../../components/account/AccountMoments';

/** Forgot password: email → 6-digit code → new password, then signed in. */
const ForgotPassword: React.FC = () => {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  const sendCode = async (event?: React.FormEvent) => {
    event?.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result = await authService.requestPasswordReset(email.trim());
      setNotice(`${result.message} It can take a minute to arrive; check your spam folder too.`);
      setResendIn(result.resendInSeconds || 60);
      setStep('code');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not send a code. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const reset = async (event: React.FormEvent) => {
    event.preventDefault();
    // Same rules as the server, checked here first for a quicker answer.
    const problem = !/^\d{6}$/.test(code) ? 'Enter the six-digit code from your email.'
      : password.length < 8 ? 'Your new password must be at least 8 characters.'
        : password.length > 64 ? 'Your new password must be at most 64 characters.'
          : password !== confirm ? 'The new passwords don’t match.'
            : '';
    if (problem) { setError(problem); return; }
    setError('');
    setBusy(true);
    try {
      const session = await authService.resetPassword({ email: email.trim(), code, newPassword: password });
      dispatch(loginSuccess(session));
      navigate(homePathFor(session.role), { replace: true });
      showPasswordChanged('reset');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not reset your password. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const inputType = show ? 'text' : 'password';
  return (
    <div className={styles.container} data-theme="light">
      <section className={styles.authShell}>
        <div className={styles.formPanel}>
          <div className={styles.card}>
            <div className={styles.header}>
              <h2 className={styles.title}>Reset your password</h2>
              <p className={styles.subtitle}>
                {step === 'email'
                  ? 'Enter the email you sign in with. We’ll send you a six-digit code.'
                  : <>Enter the code sent to <strong>{email.trim()}</strong> and choose a new password.</>}
              </p>
            </div>

            {error && <div className={styles.errorAlert} role="alert">{error}</div>}
            {notice && step === 'code' && <p className={styles.helperText} role="status">{notice}</p>}

            {step === 'email' ? (
              <form onSubmit={sendCode} className={styles.form}>
                <div className={styles.inputGroup}>
                  <label htmlFor="reset-email">Email address</label>
                  <div className={styles.fieldShell}>
                    <Mail size={18} aria-hidden="true" />
                    <input id="reset-email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false}
                      value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
                  </div>
                </div>
                <button type="submit" className={styles.submitButton} disabled={busy}>
                  <span>{busy ? 'Sending…' : 'Send code'}</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </form>
            ) : (
              <form onSubmit={reset} className={styles.form}>
                <div className={styles.inputGroup}>
                  <label htmlFor="reset-code">Code from your email</label>
                  <div className={styles.fieldShell}>
                    <KeyRound size={18} aria-hidden="true" />
                    <input id="reset-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                      value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit code" required />
                  </div>
                </div>
                <div className={styles.inputGroup}>
                  <label htmlFor="reset-password">New password</label>
                  <div className={styles.fieldShell}>
                    <Lock size={18} aria-hidden="true" />
                    <input id="reset-password" type={inputType} autoComplete="new-password" minLength={8} maxLength={64}
                      value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" required />
                    <button type="button" className={styles.revealButton} onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide passwords' : 'Show passwords'}>
                      {show ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                <div className={styles.inputGroup}>
                  <label htmlFor="reset-confirm">Confirm new password</label>
                  <div className={styles.fieldShell}>
                    <Lock size={18} aria-hidden="true" />
                    <input id="reset-confirm" type={inputType} autoComplete="new-password" maxLength={64}
                      value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type it again" required />
                  </div>
                </div>
                <button type="submit" className={styles.submitButton} disabled={busy}>
                  <span>{busy ? 'Saving…' : 'Set new password'}</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
                <p className={styles.helperText}>
                  {resendIn > 0
                    ? `No code? You can ask for another in ${resendIn}s.`
                    : <button type="button" className={styles.helperLink} onClick={() => void sendCode()} disabled={busy}>Send a new code</button>}
                  <br />
                  <button type="button" className={styles.helperLink} onClick={() => { setStep('email'); setCode(''); setError(''); }}>Use a different email</button>
                </p>
              </form>
            )}

            <p className={styles.helperText}>
              Remembered it? <Link to="/login" className={styles.helperLink}>Back to log in</Link>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

export default ForgotPassword;
