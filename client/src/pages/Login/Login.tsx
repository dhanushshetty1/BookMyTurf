import React, { useState } from 'react';
import { useDispatch } from 'react-redux';
import { isAxiosError } from 'axios';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { ArrowRight, Lock, Mail } from 'lucide-react';
import { loginSuccess } from '../../features/auth/authSlice';
import { authService } from '../../services/authService';
import styles from './Login.module.css';
import { apiErrorMessage } from '../../utils/apiError';
import { homePathFor } from './homePath';
import { sessionEndedFrom } from '../../utils/signedOut';
import SignedOutMoment from './SignedOutMoment';

const Login: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [emailNeedsVerification, setEmailNeedsVerification] = useState(false);
  const location = useLocation();
  // Sent here because the password changed elsewhere or TurfArena support signed this account
  // out: "Signed out" says why, then a quiet line stays above the form.
  const [signedOut, setSignedOut] = useState(() => {
    const params = new URLSearchParams(location.search);
    return params.get('session') === 'ended' ? sessionEndedFrom({ reason: params.get('reason'), endedAt: params.get('at') }) : null;
  });
  const [notice, setNotice] = useState(() => (new URLSearchParams(location.search).get('session') === 'ended'
    ? 'You’ve been signed out. Log in again to continue.' : ''));
  const [isLoading, setIsLoading] = useState(false);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setEmailNeedsVerification(false);
    setIsLoading(true);

    try {
      const data = await authService.login({ email: email.trim(), password });
      dispatch(loginSuccess(data));
      
      if (data.role !== 'USER') {
        navigate(homePathFor(data.role));
      } else {
        const returnTo = location.state?.returnTo;
        const safeReturnPath = returnTo?.pathname?.startsWith('/') && !returnTo.pathname.startsWith('//');
        navigate(safeReturnPath ? `${returnTo.pathname}${returnTo.search || ''}` : '/dashboard', {
          replace: true,
          state: safeReturnPath ? returnTo.state : undefined,
        });
      }
    } catch (err) {
      setError(apiErrorMessage(err, 'Invalid email or password'));
      setEmailNeedsVerification(isAxiosError(err) && err.response?.data?.code === 'EMAIL_NOT_VERIFIED');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setError('');
    try {
      const result = await authService.resendEmailVerification(email);
      setNotice(result.message || 'If the account needs verification, a code has been sent.');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not request a verification code.'));
    }
  };

  return (
    <div className={styles.container} data-theme="light">
      <section className={styles.authShell}>
        <div className={styles.formPanel}>
          <div className={styles.card}>
            <div className={styles.header}>
              <h2 className={styles.title}>Log in to your account</h2>
              <p className={styles.subtitle}>Enter your details to continue booking sports turfs.</p>
            </div>
            
            {error && <div className={styles.errorAlert}>{error}</div>}
            {notice && <p className={styles.helperText}>{notice}</p>}
            {emailNeedsVerification && <button type="button" className={styles.helperLink} onClick={() => void handleResendVerification()}>Resend verification code</button>}

            <form onSubmit={handleLogin} className={styles.form}>
              <div className={styles.inputGroup}>
                <label htmlFor="email">Email address</label>
                <div className={styles.fieldShell}>
                  <Mail size={18} aria-hidden="true" />
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                </div>
              </div>
              
              <div className={styles.inputGroup}>
                <div className={styles.labelRow}>
                  <label htmlFor="password">Password</label>
                  <Link to="/forgot-password">Forgot password?</Link>
                </div>
                <div className={styles.fieldShell}>
                  <Lock size={18} aria-hidden="true" />
                  <input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    minLength={1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                  />
                </div>
              </div>
              
              <button 
                 type="submit" 
                 className={styles.submitButton}
                 disabled={isLoading}
              >
                <span>{isLoading ? 'Logging in...' : 'Log In'}</span>
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            </form>

            <p className={styles.helperText}>
              Don't have an account? <Link to="/register" state={location.state} className={styles.helperLink}>Sign up</Link>
            </p>
          </div>
        </div>
      </section>
      {signedOut && (
        <SignedOutMoment
          ended={signedOut}
          onClose={() => { setSignedOut(null); document.getElementById('email')?.focus(); }}
          onReset={() => navigate('/forgot-password')}
        />
      )}
    </div>
  );
};

export default Login;
