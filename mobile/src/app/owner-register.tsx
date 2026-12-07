import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, KeyRound, Lock } from 'lucide-react-native';
import { Alert, Button, Display, Input, Loader, Screen, Slash, TopBar } from '../components/ui';
import { colors, space, type } from '../components/ui/theme';
import { useTheme } from '../components/ui/useTheme';
import { ownerOnboardingService } from '../services';
import { apiErrorMessage } from '../services/api';
import { loginSuccess, useAppDispatch } from '../store';
import { ApplicationMoment } from '../components/owner/ApplicationMoment';

type Invitation = {
  id: string; name: string; email: string; phone: string; turfName: string; turfLocation: string; requiresPassword: boolean;
  createdAt: string; invitedAt: string | null;
};

/**
 * Owner invitation. Opens from a deep link (turfarena://owner-register?token=...)
 * or by pasting the token / link from the invitation email.
 */
export default function OwnerRegisterScreen() {
  useTheme();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const params = useLocalSearchParams<{ token?: string }>();
  const [tokenInput, setTokenInput] = useState(params.token || '');
  const [token, setToken] = useState(params.token || '');
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(Boolean(params.token));
  const [submitting, setSubmitting] = useState(false);
  // "You're in" (design 38) opens over the form when the invitation checks out.
  const [welcomed, setWelcomed] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    ownerOnboardingService.invitationDetails(token)
      .then((data) => { if (active) setInvitation(data); })
      .catch((err) => { if (active) setError(apiErrorMessage(err, 'This registration link is invalid or expired.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const applyToken = () => {
    const raw = tokenInput.trim();
    const match = /[?&]token=([^&#\s]+)/.exec(raw);
    const next = match ? decodeURIComponent(match[1]) : raw;
    if (!next || next === token) return;
    setError('');
    setInvitation(null);
    setLoading(true);
    setToken(next);
  };

  const submit = async () => {
    setError('');
    if (invitation?.requiresPassword) {
      if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
      if (password !== confirm) { setError('Passwords do not match.'); return; }
    }
    setSubmitting(true);
    try {
      const account = await ownerOnboardingService.completeRegistration(token, invitation?.requiresPassword ? password : undefined);
      dispatch(loginSuccess(account));
      router.dismissAll();
      router.replace('/owner');
    } catch (err) {
      setError(apiErrorMessage(err, 'Registration could not be completed. Ask the platform team to send a new link.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar />
      <View>
        <Text style={type.eyebrow}>Owner invitation</Text>
        <Display size={40} style={{ marginTop: 6, marginLeft: 3 }}>Claim your</Display>
        <Display size={40} color={colors.accent} style={{ marginLeft: 3 }}>console.</Display>
        <Slash style={{ marginTop: 10, marginLeft: 4 }} />
        <Text style={[type.body, { marginTop: space.lg, marginBottom: space.lg }]}>
          {invitation ? `${invitation.turfName} · ${invitation.turfLocation}` : 'Paste the registration link or token from your invitation email.'}
        </Text>
        <Alert message={error} />
        {!invitation && !loading ? (
          <>
            <Input label="Invitation link or token" icon={KeyRound} value={tokenInput} onChangeText={setTokenInput} autoCapitalize="none" autoCorrect={false} placeholder="https://…/owner/register?token=…" />
            <Button title="Check invitation" onPress={applyToken} disabled={!tokenInput.trim()} />
          </>
        ) : null}
        {loading ? <Loader message="Checking your invitation…" /> : null}
        {invitation ? (
          <>
            <Text style={[type.h3]}>{invitation.name}</Text>
            <Text style={[type.small, { marginBottom: space.lg }]}>{invitation.email} · {invitation.phone}</Text>
            {invitation.requiresPassword ? (
              <>
                <Input label="Create password" icon={Lock} value={password} onChangeText={setPassword} secureTextEntry placeholder="At least 8 characters" maxLength={64} autoComplete="new-password" />
                <Input label="Confirm password" icon={Lock} value={confirm} onChangeText={setConfirm} secureTextEntry placeholder="Enter it again" maxLength={64} />
              </>
            ) : <Text style={[type.body, { marginBottom: space.lg }]}>This invitation upgrades your existing player account. Your current password will stay the same.</Text>}
            <Button
              title={submitting ? 'Creating account…' : invitation.requiresPassword ? 'Create owner account' : 'Accept invitation'}
              iconRight={ArrowRight}
              loading={submitting}
              onPress={submit}
            />
          </>
        ) : null}
      </View>
      {invitation && !welcomed ? (
        <ApplicationMoment
          application={{ ...invitation, status: 'INVITED', reviewNote: null, updatedAt: invitation.invitedAt || invitation.createdAt, completedAt: null }}
          onClose={() => setWelcomed(true)}
          primary={{ label: 'Finish registration', icon: ArrowRight, onPress: () => setWelcomed(true) }}
          secondary={[{ label: "I'll do it later", onPress: () => { setWelcomed(true); if (router.canGoBack()) router.back(); else router.replace('/'); } }]}
        />
      ) : null}
    </Screen>
  );
}
