import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, KeyRound, Lock, Mail } from 'lucide-react-native';
import { Alert, Button, Display, Input, LinkText, Screen, Slash, TopBar } from '../components/ui';
import { colors, space, type } from '../components/ui/theme';
import { useTheme } from '../components/ui/useTheme';
import { authService } from '../services';
import { apiErrorMessage } from '../services/api';
import { loginSuccess, useAppDispatch } from '../store';
import { navigateAfterLogin } from '../lib/postLogin';
import { showAccountMoment } from '../components/launch/AccountMoments';

/** Forgot password: email → 6-digit code → new password, then signed in. Same steps as the website. */
export default function ForgotPasswordScreen() {
  useTheme();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { email: emailParam, returnBack } = useLocalSearchParams<{ email?: string; returnBack?: string }>();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(emailParam || '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const sendCode = async () => {
    if (!email.trim()) { setError('Enter the email you sign in with.'); return; }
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

  const reset = async () => {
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
      // Close this screen and the login screen under it.
      navigateAfterLogin(router, session.role, { returnBack: returnBack === '1', depth: 2 });
      showAccountMoment({ kind: 'password', via: 'reset', at: new Date().toISOString() });
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not reset your password. Please try again.'));
      setBusy(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar modal />
      <View>
        <Text style={type.eyebrow}>Forgot password</Text>
        <Display size={42} style={{ marginTop: 6, marginLeft: 3 }}>Get back</Display>
        <Display size={42} color={colors.accent} style={{ marginLeft: 3 }}>in the game.</Display>
        <Slash style={{ marginTop: 10, marginLeft: 4 }} />
        <Text style={[type.body, { marginTop: space.lg, marginBottom: space.lg }]}>
          {step === 'email'
            ? 'Enter the email you sign in with. We’ll send you a six-digit code.'
            : `Enter the code sent to ${email.trim()} and choose a new password.`}
        </Text>
        <Alert message={error} />
        {step === 'code' ? <Alert message={notice} tone="success" /> : null}

        {step === 'email' ? (
          <>
            <Input label="Email address" icon={Mail} value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} textContentType="emailAddress" returnKeyType="send" onSubmitEditing={sendCode} />
            <Button title={busy ? 'Sending...' : 'Send code'} iconRight={ArrowRight} loading={busy} onPress={sendCode} />
          </>
        ) : (
          <>
            <Input label="Code from your email" icon={KeyRound} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit code" keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} />
            <Input label="New password" icon={Lock} value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" maxLength={64} />
            <Input label="Confirm new password" icon={Lock} value={confirm} onChangeText={setConfirm} placeholder="Type it again" secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" maxLength={64} returnKeyType="go" onSubmitEditing={reset} />
            <Button title={busy ? 'Saving...' : 'Set new password'} iconRight={ArrowRight} loading={busy} onPress={reset} />
            <View style={{ marginTop: space.lg, alignItems: 'center', gap: space.sm }}>
              {resendIn > 0
                ? <Text style={type.small}>No code? You can ask for another in {resendIn}s.</Text>
                : <LinkText onPress={sendCode}>Send a new code</LinkText>}
              <LinkText onPress={() => { setStep('email'); setCode(''); setError(''); }}>Use a different email</LinkText>
            </View>
          </>
        )}

        <Text style={[type.body, { textAlign: 'center', marginTop: space.lg }]}>
          Remembered it? <LinkText onPress={() => router.back()}>Back to log in</LinkText>
        </Text>
      </View>
    </Screen>
  );
}
