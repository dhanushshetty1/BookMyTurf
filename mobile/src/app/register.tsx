import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, Lock, Mail, Phone, User } from 'lucide-react-native';
import { Alert, Button, Display, Input, LinkText, Screen, Slash, TopBar } from '../components/ui';
import { colors, space, type } from '../components/ui/theme';
import { useTheme } from '../components/ui/useTheme';
import { authService } from '../services';
import { apiErrorMessage } from '../services/api';
import { loginSuccess, useAppDispatch } from '../store';
import { navigateAfterLogin } from '../lib/postLogin';
import { isValidPhone, PHONE_ERROR, phoneInputProps, sanitizePhoneInput } from '../utils/phone';

export default function RegisterScreen() {
  useTheme();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { returnBack, viaLogin } = useLocalSearchParams<{ returnBack?: string; viaLogin?: string }>();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [verificationEmail, setVerificationEmail] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const validate = () => {
    if (form.name.trim().length < 2) return 'Enter your full name.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return 'Enter a valid email address.';
    if (!isValidPhone(form.phone)) return PHONE_ERROR;
    if (form.password.length < 8 || form.password.length > 64) return 'Password must be 8 to 64 characters.';
    return '';
  };

  const handleRegister = async () => {
    const problem = validate();
    setError(problem);
    if (problem) return;
    setIsLoading(true);
    try {
      const data = await authService.register({ ...form, email: form.email.trim(), name: form.name.trim(), phone: form.phone.trim() });
      // Development server skips email verification and returns a logged-in session.
      if (data.verificationRequired === false && data.token) {
        dispatch(loginSuccess(data));
        navigateAfterLogin(router, data.role, { returnBack: returnBack === '1', depth: viaLogin === '1' ? 2 : 1 });
        return;
      }
      setVerificationEmail(data.email || form.email.trim().toLowerCase());
      setPending(true);
      setNotice(data.deliveryFailed
        ? 'Your account was created, but we could not send the code. Request another code below.'
        : 'We sent a six-digit verification code to your email.');
    } catch (err) {
      setError(apiErrorMessage(err, 'Registration failed'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerify = async () => {
    setError('');
    if (code.length !== 6) { setError('Enter the six-digit code.'); return; }
    setIsLoading(true);
    try {
      const data = await authService.verifyEmail({ email: verificationEmail, code });
      dispatch(loginSuccess(data));
      navigateAfterLogin(router, data.role, { returnBack: returnBack === '1', depth: viaLogin === '1' ? 2 : 1 });
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not verify that code.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    setError(''); setNotice(''); setIsLoading(true);
    try { setNotice((await authService.resendEmailVerification(verificationEmail)).message); }
    catch (err) { setError(apiErrorMessage(err, 'Could not request a new code.')); }
    finally { setIsLoading(false); }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar modal />
      <View>
        <Text style={type.eyebrow}>{pending ? 'One last step' : 'Create account'}</Text>
        <Display size={42} style={{ marginTop: 6, marginLeft: 3 }}>{pending ? 'Verify' : 'Join the'}</Display>
        <Display size={42} color={colors.accent} style={{ marginLeft: 3 }}>{pending ? 'your email.' : 'arena.'}</Display>
        <Slash style={{ marginTop: 10, marginLeft: 4 }} />
        <Text style={[type.body, { marginTop: space.lg, marginBottom: space.lg }]}>
          {pending ? `Enter the code sent to ${verificationEmail}.` : 'Create a player account to discover and book available sports turfs.'}
        </Text>
        <Alert message={error} />
        <Alert message={notice} tone="success" />

        {pending ? (
          <>
            <Input label="Six-digit code" icon={Mail} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} />
            <Button title={isLoading ? 'Verifying...' : 'Verify email'} iconRight={ArrowRight} loading={isLoading} onPress={handleVerify} />
            <Button title="Resend code" variant="ghost" disabled={isLoading} onPress={handleResend} style={{ marginTop: space.sm }} />
          </>
        ) : (
          <>
            <Input label="Full name" icon={User} value={form.name} onChangeText={set('name')} placeholder="Enter your name" maxLength={100} autoComplete="name" textContentType="name" />
            <Input label="Email address" icon={Mail} value={form.email} onChangeText={set('email')} placeholder="you@example.com" maxLength={254} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
            <Input label="Phone number" icon={Phone} value={form.phone} onChangeText={(v) => set('phone')(sanitizePhoneInput(v))} {...phoneInputProps} />
            <Input label="Password" icon={Lock} value={form.password} onChangeText={set('password')} placeholder="At least 8 characters" secureTextEntry autoComplete="new-password" textContentType="newPassword" maxLength={64} />
            <Button title={isLoading ? 'Creating account...' : 'Create Account'} iconRight={ArrowRight} loading={isLoading} onPress={handleRegister} />
            <View style={{ marginTop: space.lg, gap: space.sm }}>
              <Text style={[type.body, { textAlign: 'center' }]}>Already have an account? <LinkText onPress={() => router.back()}>Log in</LinkText></Text>
              <Text style={[type.body, { textAlign: 'center' }]}>Are you a turf owner? <LinkText onPress={() => router.push('/owner-apply')}>Apply for an owner account</LinkText></Text>
            </View>
          </>
        )}
      </View>
    </Screen>
  );
}
