import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, Lock, Mail } from 'lucide-react-native';
import { Alert, Button, Display, Input, LinkText, Screen, Slash, TopBar } from '../components/ui';
import { colors, space, type } from '../components/ui/theme';
import { useTheme } from '../components/ui/useTheme';
import { authService } from '../services';
import { apiErrorMessage } from '../services/api';
import { loginSuccess, useAppDispatch } from '../store';
import { navigateAfterLogin } from '../lib/postLogin';

export default function LoginScreen() {
  useTheme();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { returnBack } = useLocalSearchParams<{ returnBack?: string }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleLogin = async () => {
    setError(''); setNotice(''); setNeedsVerification(false);
    if (!email.trim() || !password) { setError('Enter your email and password.'); return; }
    setIsLoading(true);
    try {
      const data = await authService.login({ email: email.trim(), password });
      dispatch(loginSuccess(data));
      navigateAfterLogin(router, data.role, { returnBack: returnBack === '1' });
    } catch (err: any) {
      setError(apiErrorMessage(err, 'Invalid email or password'));
      setNeedsVerification(err?.response?.data?.code === 'EMAIL_NOT_VERIFIED');
    } finally {
      setIsLoading(false);
    }
  };

  const resend = async () => {
    setError('');
    try {
      const result = await authService.resendEmailVerification(email.trim());
      setNotice(result.message || 'If the account needs verification, a code has been sent.');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not request a verification code.'));
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar modal />
      <View>
        <Text style={type.eyebrow}>Welcome back</Text>
        <Display size={42} style={{ marginTop: 6, marginLeft: 3 }}>Back on</Display>
        <Display size={42} color={colors.accent} style={{ marginLeft: 3 }}>the pitch.</Display>
        <Slash style={{ marginTop: 10, marginLeft: 4 }} />
        <Text style={[type.body, { marginTop: space.lg, marginBottom: space.lg }]}>Enter your details to continue booking sports turfs.</Text>
        <Alert message={error} />
        <Alert message={notice} tone="success" />
        {needsVerification ? <Button title="Resend verification code" variant="ghost" onPress={resend} style={{ marginBottom: space.sm }} /> : null}
        <Input label="Email address" icon={Mail} value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} textContentType="emailAddress" />
        <Input label="Password" icon={Lock} value={password} onChangeText={setPassword} placeholder="Enter your password" secureTextEntry autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={handleLogin} />
        <LinkText
          style={{ alignSelf: 'flex-end', marginTop: -space.xs, marginBottom: space.md }}
          onPress={() => router.push({ pathname: '/forgot-password', params: { email: email.trim(), ...(returnBack === '1' ? { returnBack: '1' } : {}) } })}
        >
          Forgot password?
        </LinkText>
        <Button title={isLoading ? 'Logging in...' : 'Log In'} iconRight={ArrowRight} loading={isLoading} onPress={handleLogin} />
        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <Text style={[type.body, { textAlign: 'center' }]}>
            Don&apos;t have an account?{' '}
            <LinkText onPress={() => router.push({ pathname: '/register', params: returnBack === '1' ? { returnBack: '1', viaLogin: '1' } : {} })}>Sign up</LinkText>
          </Text>
        </View>
      </View>
    </Screen>
  );
}
