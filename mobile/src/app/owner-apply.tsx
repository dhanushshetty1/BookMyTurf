import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowRight, Building2, Mail, MapPin, MessageSquare, Phone, User } from 'lucide-react-native';
import { Alert, Button, Display, Input, Screen, Slash, TopBar } from '../components/ui';
import { colors, space, type } from '../components/ui/theme';
import { useTheme } from '../components/ui/useTheme';
import { ownerOnboardingService } from '../services';
import { apiErrorMessage } from '../services/api';
import { isValidPhone, phoneInputProps, sanitizePhoneInput } from '../utils/phone';

export default function OwnerApplyScreen() {
  useTheme();
  const router = useRouter();
  const [form, setForm] = useState({ name: '', email: '', phone: '', turfName: '', turfLocation: '', message: '' });
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async () => {
    if (form.name.trim().length < 2 || !form.email.trim() || !isValidPhone(form.phone) || form.turfName.trim().length < 2 || form.turfLocation.trim().length < 2) {
      setError('Fill in your name, email, 10-digit phone, turf name and location.');
      return;
    }
    setLoading(true); setError('');
    try {
      await ownerOnboardingService.apply({ ...form, message: form.message || undefined });
      setSubmitted(true);
    } catch (err) {
      setError(apiErrorMessage(err, 'We could not submit the application. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar />
      <View>
        <Text style={type.eyebrow}>Turf owner</Text>
        <Display size={40} style={{ marginTop: 6, marginLeft: 3 }}>{submitted ? 'Application' : 'List your'}</Display>
        <Display size={40} color={colors.accent} style={{ marginLeft: 3 }}>{submitted ? 'received.' : 'turf.'}</Display>
        <Slash style={{ marginTop: 10, marginLeft: 4 }} />
        <Text style={[type.body, { marginTop: space.lg, marginBottom: space.lg }]}>
          {submitted
            ? 'Our platform team will review your details. If approved, we will email you a secure account registration link.'
            : 'Tell us about yourself and your venue. This request does not create an account or grant access.'}
        </Text>
        <Alert message={error} />
        {submitted ? (
          <>
            <Text style={type.body}>We’ll use {form.email} to contact you. Your phone number is collected for review and is not verified by SMS.</Text>
            <Button title="Done" onPress={() => router.back()} style={{ marginTop: space.lg }} />
          </>
        ) : (
          <>
            <Input label="Your name" icon={User} value={form.name} onChangeText={set('name')} placeholder="Full name" maxLength={100} />
            <Input label="Email" icon={Mail} value={form.email} onChangeText={set('email')} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
            <Input label="Phone number" icon={Phone} value={form.phone} onChangeText={(v) => set('phone')(sanitizePhoneInput(v))} {...phoneInputProps} />
            <Input label="Turf / business name" icon={Building2} value={form.turfName} onChangeText={set('turfName')} placeholder="Venue name" maxLength={150} />
            <Input label="Turf location" icon={MapPin} value={form.turfLocation} onChangeText={set('turfLocation')} placeholder="Area, city" maxLength={250} />
            <Input label="More details (optional)" icon={MessageSquare} value={form.message} onChangeText={set('message')} placeholder="Anything that helps us review your request" multiline maxLength={1000} />
            <Button title={loading ? 'Submitting…' : 'Submit application'} iconRight={ArrowRight} loading={loading} onPress={submit} />
          </>
        )}
      </View>
    </Screen>
  );
}
