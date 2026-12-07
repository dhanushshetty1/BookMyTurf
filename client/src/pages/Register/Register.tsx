import React, { useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { ArrowRight, Lock, Mail, Phone, User } from 'lucide-react';
import { phoneInputProps, sanitizePhoneInput } from '../../utils/phone';
import { apiErrorMessage } from '../../utils/apiError';
import { loginSuccess, type AuthUser } from '../../features/auth/authSlice';
import { authService } from '../../services/authService';
import styles from '../Login/Login.module.css';

const Register: React.FC = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [verificationEmail, setVerificationEmail] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [verificationPending, setVerificationPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const data = await authService.register({ name, email, password, phone });
      // Development server skips email verification and returns a logged-in session.
      if (data.verificationRequired === false && data.token) {
        finishLogin(data);
        return;
      }
      setVerificationEmail(data.email || email.trim().toLowerCase());
      setVerificationPending(true);
      setNotice(data.deliveryFailed
        ? 'Your account was created, but we could not send the code. Request another code below.'
        : 'We sent a six-digit verification code to your email.');
    } catch (err) {
      setError(apiErrorMessage(err, 'Registration failed'));
    } finally {
      setIsLoading(false);
    }
  };

  const finishLogin = (data: AuthUser) => {
    dispatch(loginSuccess(data));
    const returnTo = location.state?.returnTo;
    const safeReturnPath = returnTo?.pathname?.startsWith('/') && !returnTo.pathname.startsWith('//');
    navigate(safeReturnPath ? `${returnTo.pathname}${returnTo.search || ''}` : '/dashboard', {
      replace: true,
      state: safeReturnPath ? returnTo.state : undefined,
    });
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setIsLoading(true);
    try { finishLogin(await authService.verifyEmail({ email: verificationEmail, code: verificationCode })); }
    catch (err) { setError(apiErrorMessage(err, 'Could not verify that code.')); }
    finally { setIsLoading(false); }
  };

  const handleResend = async () => {
    setError(''); setNotice(''); setIsLoading(true);
    try { const result = await authService.resendEmailVerification(verificationEmail); setNotice(result.message); }
    catch (err) { setError(apiErrorMessage(err, 'Could not request a new code.')); }
    finally { setIsLoading(false); }
  };

  return (
    <div className={styles.container} data-theme="light">
      <section className={styles.authShell}>
        <div className={styles.formPanel}>
          <div className={`${styles.card} ${styles.registerCard}`}>
            <div className={styles.header}>
              <span className={styles.formBadge}>Create account</span>
              <h2 className={styles.title}>{verificationPending ? 'Verify your email' : 'Start with TurfArena'}</h2>
              <p className={styles.subtitle}>{verificationPending ? `Enter the code sent to ${verificationEmail}.` : 'Create a player account to discover and book available sports turfs.'}</p>
            </div>
            
            {error && <div className={styles.errorAlert}>{error}</div>}
            {notice && <div className={styles.successAlert || styles.helperText}>{notice}</div>}

            {verificationPending ? <form onSubmit={handleVerify} className={styles.form}>
              <div className={styles.inputGroup}><label htmlFor="verification-code">Six-digit code</label><div className={styles.fieldShell}><Mail size={18} aria-hidden="true" /><input id="verification-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={verificationCode} onChange={e => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required /></div></div>
              <button type="submit" className={styles.submitButton} disabled={isLoading}><span>{isLoading ? 'Verifying...' : 'Verify email'}</span><ArrowRight size={18} aria-hidden="true" /></button>
              <button type="button" className={styles.helperLink} disabled={isLoading} onClick={() => void handleResend()}>Resend code</button>
            </form> : <form onSubmit={handleRegister} className={styles.form}>
              <div className={styles.inputGroup}>
                <label htmlFor="name">Full name</label>
                <div className={styles.fieldShell}>
                  <User size={18} aria-hidden="true" />
                  <input
                    id="name"
                    type="text"
                    autoComplete="name"
                    minLength={2}
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your name"
                    required
                  />
                </div>
              </div>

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
                <label htmlFor="phone">Phone number</label>
                <div className={styles.fieldShell}>
                  <Phone size={18} aria-hidden="true" />
                  <input
                    id="phone"
                    {...phoneInputProps}
                    value={phone}
                    onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                    required
                  />
                </div>
              </div>
              
              <div className={styles.inputGroup}>
                <label htmlFor="password">Password</label>
                <div className={styles.fieldShell}>
                  <Lock size={18} aria-hidden="true" />
                  <input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={64}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    required
                  />
                </div>
              </div>

              <button 
                 type="submit" 
                 className={styles.submitButton}
                 disabled={isLoading}
              >
                <span>{isLoading ? 'Creating account...' : 'Create Account'}</span>
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            </form>}

            {!verificationPending && <p className={styles.helperText}>
              Already have an account? <Link to="/login" className={styles.helperLink}>Log in</Link>
            </p>}
            {!verificationPending && <p className={styles.helperText}>Are you a turf owner? <Link to="/owner/apply" className={styles.helperLink}>Apply for an owner account</Link></p>}
          </div>
        </div>
      </section>
    </div>
  );
};

export default Register;
