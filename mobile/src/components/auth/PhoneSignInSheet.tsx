import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AtSign, KeyRound, Mail, Phone, UserRound } from 'lucide-react-native';
import { Alert, Button, Input, Sheet } from '../ui';
import { colors, fonts, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { authService } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { loginSuccess, useAppDispatch } from '../../store';
import { haptics } from '../../lib/haptics';
import { setToken } from '../../lib/session';
import { isValidPhone, PHONE_ERROR, phoneInputProps, sanitizePhoneInput } from '../../utils/phone';

type Step = 'phone' | 'code' | 'details';
const RESEND_SECONDS = 60;

/**
 * Sign in without leaving what you were doing (e.g. the booking you picked): phone number,
 * the texted code, and for a new number a name and email once. Calls `onSignedIn` when the
 * player is signed in; "Log in with email" hands over to the full login screen.
 * Mount it only while it is open, so it starts fresh.
 */
export const PhoneSignInSheet: React.FC<{
  title?: string;
  onClose: () => void;
  onSignedIn: () => void;
  onUseEmail: () => void;
}> = ({ title = 'Sign in to book', onClose, onSignedIn, onUseEmail }) => {
  useTheme();
  const dispatch = useAppDispatch();
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [signupProof, setSignupProof] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [emailHint, setEmailHint] = useState(false); // the server says this number must use email login
  const [resendIn, setResendIn] = useState(0);

  // Countdown for "Send again".
  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const fail = (err: unknown, fallback: string) => {
    haptics.warning();
    setError(apiErrorMessage(err, fallback));
    setEmailHint((err as any)?.response?.data?.code === 'USE_EMAIL_LOGIN' || (err as any)?.response?.data?.code === 'PHONE_SIGNIN_UNAVAILABLE');
  };

  const run = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError('');
    setEmailHint(false);
    try { await work(); } catch (err) { fail(err, fallback); } finally { setBusy(false); }
  };

  const signedIn = (session: any) => {
    haptics.success();
    // The token first, so whatever runs next (e.g. paying) is already signed in.
    setToken(session.token);
    dispatch(loginSuccess(session));
    onSignedIn();
  };

  const sendCode = () => {
    if (!isValidPhone(phone)) { setError(PHONE_ERROR); return; }
    void run(async () => {
      await authService.requestPhoneCode(phone);
      setCode('');
      setStep('code');
      setResendIn(RESEND_SECONDS);
    }, 'We could not send a code. Please try again.');
  };

  const verify = () => {
    if (!/^\d{6}$/.test(code)) { setError('Enter the six-digit code we sent you.'); return; }
    void run(async () => {
      const result = await authService.verifyPhoneCode(phone, code);
      if (result.session) signedIn(result.session);
      else if (result.signupProof) { setSignupProof(result.signupProof); setStep('details'); }
    }, 'We could not check that code. Please try again.');
  };

  const finishSignup = () => {
    if (name.trim().length < 2) { setError('Enter your name.'); return; }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError('Enter a valid email address.'); return; }
    void run(async () => {
      signedIn(await authService.completePhoneSignup({ signupProof, name: name.trim(), email: email.trim() }));
    }, 'We could not create your account. Please try again.');
  };

  const masked = `******${phone.slice(-4)}`;
  const action = step === 'phone'
    ? <Button title="Send code" icon={Phone} loading={busy} onPress={sendCode} />
    : step === 'code'
      ? <Button title="Continue" icon={KeyRound} loading={busy} onPress={verify} />
      : <Button title="Create account & continue" icon={UserRound} loading={busy} onPress={finishSignup} />;

  return (
    <Sheet
      visible
      onClose={onClose}
      dismissable={!busy}
      title={step === 'details' ? 'Almost done' : title}
      subtitle={step === 'phone' ? 'We will text you a 6-digit code.' : step === 'code' ? `Code sent to ${masked}` : 'New here? Add your name and email once.'}
      footer={action}
    >
      <Alert message={error} />
      {emailHint ? <Button title="Log in with email" icon={Mail} variant="secondary" small onPress={onUseEmail} style={{ marginBottom: space.md }} /> : null}

      {step === 'phone' ? (
        <Input label="Mobile number" icon={Phone} value={phone} onChangeText={(v) => setPhone(sanitizePhoneInput(v))} autoFocus {...phoneInputProps} returnKeyType="send" onSubmitEditing={sendCode} />
      ) : step === 'code' ? (
        <>
          <Input
            label="Six-digit code"
            icon={KeyRound}
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            autoFocus
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            returnKeyType="done"
            onSubmitEditing={verify}
          />
          <View style={styles.row}>
            <LinkButton label="Change number" onPress={() => { setStep('phone'); setError(''); }} />
            {resendIn > 0
              ? <Text style={type.small}>Send again in {resendIn}s</Text>
              : <LinkButton label="Send again" onPress={sendCode} />}
          </View>
        </>
      ) : (
        <>
          <Input label="Name" icon={UserRound} value={name} onChangeText={setName} autoCapitalize="words" autoComplete="name" textContentType="name" maxLength={100} autoFocus />
          <Input label="Email" icon={AtSign} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" maxLength={254} />
        </>
      )}

      {step === 'phone' && !emailHint ? (
        <View style={styles.row}>
          <Text style={type.small}>Have a password?</Text>
          <LinkButton label="Log in with email" onPress={onUseEmail} />
        </View>
      ) : null}
    </Sheet>
  );
};

const LinkButton: React.FC<{ label: string; onPress: () => void }> = ({ label, onPress }) => {
  useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button">
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
};

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, marginBottom: space.md },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.accent },
}));
