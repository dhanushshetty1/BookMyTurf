import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ArrowRight, Building2, FileText, LogIn, Mail, MapPin, MessageSquare, Pencil, Phone, User } from 'lucide-react-native';
import { Alert, Button, Card, Display, Input, Screen, Slash, TopBar } from '../components/ui';
import { colors, space, type } from '../components/ui/theme';
import { useTheme } from '../components/ui/useTheme';
import { ApplicationMoment } from '../components/owner/ApplicationMoment';
import type { MomentAction } from '../components/booking/moments/MomentScreen';
import { ownerOnboardingService } from '../services';
import { apiErrorMessage } from '../services/api';
import { isValidPhone, phoneInputProps, sanitizePhoneInput } from '../utils/phone';
import { APPLICATION_STORAGE_KEY, type OwnerApplicationView, type SavedApplication } from '../utils/ownerApplication';

const EMPTY_FORM: SavedApplication['form'] = { name: '', email: '', phone: '', turfName: '', turfLocation: '', message: '' };

/**
 * Apply to list a venue. The phone keeps the application (its id and the form), so coming back
 * here shows where it stands: "In review", "You're in" or "Not this time"
 * (design/gate-and-account-moments 37–39). Same as the website's /owner/apply.
 */
export default function OwnerApplyScreen() {
  useTheme();
  const router = useRouter();
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState<SavedApplication | null>(null);
  const [application, setApplication] = useState<OwnerApplicationView | null>(null);
  const [showStatus, setShowStatus] = useState(false);
  const [checking, setChecking] = useState(false);
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const checkStatus = async (entry: SavedApplication, open = true) => {
    setChecking(true);
    try {
      setApplication(await ownerOnboardingService.status(entry.id));
      if (open) setShowStatus(true);
    } catch (err: any) {
      // Gone (removed by the team): start again.
      if (err?.response?.status === 404) {
        await AsyncStorage.removeItem(APPLICATION_STORAGE_KEY).catch(() => undefined);
        setSaved(null);
      } else if (open) {
        setError(apiErrorMessage(err, 'Could not check your application. Try again.'));
      }
    } finally {
      setChecking(false);
    }
  };

  // An application sent from this phone: show where it stands.
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(APPLICATION_STORAGE_KEY).then((raw) => {
      const entry: SavedApplication | null = raw ? JSON.parse(raw) : null;
      if (!active || !entry?.id) return;
      setSaved(entry);
      void checkStatus(entry);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const submit = async () => {
    if (form.name.trim().length < 2 || !form.email.trim() || !isValidPhone(form.phone) || form.turfName.trim().length < 2 || form.turfLocation.trim().length < 2) {
      setError('Fill in your name, email, 10-digit phone, turf name and location.');
      return;
    }
    setLoading(true); setError('');
    try {
      const { application: sent } = await ownerOnboardingService.apply({ ...form, message: form.message || undefined });
      const entry: SavedApplication = { id: sent.id, form };
      await AsyncStorage.setItem(APPLICATION_STORAGE_KEY, JSON.stringify(entry)).catch(() => undefined);
      setSaved(entry);
      const now = new Date().toISOString();
      setApplication({
        id: sent.id, turfName: form.turfName.trim(), turfLocation: form.turfLocation.trim(), email: form.email.trim(),
        status: 'PENDING', reviewNote: null, createdAt: sent.createdAt || now, updatedAt: now, invitedAt: null, completedAt: null,
      });
      setShowStatus(true);
    } catch (err) {
      setError(apiErrorMessage(err, 'We could not submit the application. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const reapply = () => {
    setShowStatus(false);
    if (saved) setForm(saved.form);
  };

  const close = () => setShowStatus(false);
  const actions = (app: OwnerApplicationView): { primary: MomentAction; secondary?: MomentAction[] } => {
    switch (app.status) {
      case 'REJECTED':
        return { primary: { label: 'Fix and reapply', icon: ArrowRight, onPress: reapply }, secondary: [{ label: 'Not now', onPress: close }] };
      case 'INVITED':
        return {
          primary: { label: 'Finish registration', icon: ArrowRight, onPress: () => { close(); router.push('/owner-register'); } },
          secondary: [{ label: "I'll do it later", onPress: close }],
        };
      case 'COMPLETED':
        return { primary: { label: 'Log in', icon: LogIn, onPress: () => { close(); router.push('/login'); } } };
      default:
        return { primary: { label: 'Done', onPress: () => { close(); router.back(); } } };
    }
  };

  // Waiting for a decision, or approved: no form, just where it stands.
  const sentAndOpen = application && application.status !== 'REJECTED';

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar />
      <View>
        <Text style={type.eyebrow}>Turf owner</Text>
        <Display size={40} style={{ marginTop: 6, marginLeft: 3 }}>{sentAndOpen ? 'Your' : 'List your'}</Display>
        <Display size={40} color={colors.accent} style={{ marginLeft: 3 }}>{sentAndOpen ? 'application.' : 'turf.'}</Display>
        <Slash style={{ marginTop: 10, marginLeft: 4 }} />
        <Text style={[type.body, { marginTop: space.lg, marginBottom: space.lg }]}>
          {sentAndOpen
            ? 'Our platform team reviews every venue. If approved, we email you a secure link to create your owner account.'
            : 'Tell us about yourself and your venue. This request does not create an account or grant access.'}
        </Text>
        <Alert message={error} />
        {sentAndOpen ? (
          <Card>
            <Text style={type.h3}>{application.turfName}</Text>
            <Text style={type.small}>{application.turfLocation}</Text>
            <Button title="Check status" icon={FileText} variant="secondary" loading={checking} onPress={() => saved && void checkStatus(saved)} style={{ marginTop: space.md }} />
          </Card>
        ) : (
          <>
            {application?.status === 'REJECTED' ? (
              <Card style={{ marginBottom: space.lg }}>
                <Text style={type.h3}>Not approved yet</Text>
                <Text style={type.small}>Fix the details below and send it again.</Text>
                <Button title="See what to fix" icon={Pencil} variant="secondary" onPress={() => setShowStatus(true)} style={{ marginTop: space.md }} />
              </Card>
            ) : null}
            <Input label="Your name" icon={User} value={form.name} onChangeText={set('name')} placeholder="Full name" maxLength={100} />
            <Input label="Email" icon={Mail} value={form.email} onChangeText={set('email')} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
            <Input label="Phone number" icon={Phone} value={form.phone} onChangeText={(v) => set('phone')(sanitizePhoneInput(v))} {...phoneInputProps} />
            <Input label="Turf / business name" icon={Building2} value={form.turfName} onChangeText={set('turfName')} placeholder="Venue name" maxLength={150} />
            <Input label="Turf location" icon={MapPin} value={form.turfLocation} onChangeText={set('turfLocation')} placeholder="Area, city" maxLength={250} />
            <Input label="More details (optional)" icon={MessageSquare} value={form.message} onChangeText={set('message')} placeholder="Anything that helps us review your request" multiline maxLength={1000} />
            <Button title={loading ? 'Submitting…' : application?.status === 'REJECTED' ? 'Send again' : 'Submit application'} iconRight={ArrowRight} loading={loading} onPress={submit} />
          </>
        )}
      </View>
      {application && showStatus ? <ApplicationMoment application={application} onClose={close} {...actions(application)} /> : null}
    </Screen>
  );
}
