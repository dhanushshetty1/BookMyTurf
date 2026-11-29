import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { KeyRound, Lock, Phone, Save, Trash2, UserRound } from 'lucide-react-native';
import { Alert, Button, Input, Sheet } from '../ui';
import { colors, space, type } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { authService } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { loginSuccess, useAppDispatch, useAppSelector } from '../../store';
import { isValidPhone, PHONE_ERROR, phoneInputProps, sanitizePhoneInput, toPhoneDigits } from '../../utils/phone';

// Account sheets for the Profile tab. Mount each only while it is open, so it starts fresh.

export type Profile = { id: string; name: string; email: string; phone?: string | null; createdAt?: string };

/** Edit name and phone. Email is the login and is not editable here. */
export const EditProfileSheet: React.FC<{ profile: Profile; onClose: () => void; onSaved: (profile: Profile) => void }> = ({ profile, onClose, onSaved }) => {
  useTheme();
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(toPhoneDigits(profile.phone) || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) { setError('Name must be at least 2 characters.'); return; }
    if (!isValidPhone(phone)) { setError(PHONE_ERROR); return; }
    setSaving(true);
    setError('');
    try {
      onSaved(await authService.updateProfile({ name: trimmed, phone }));
    } catch (err) {
      setError(apiErrorMessage(err, 'We could not save your profile. Please try again.'));
      setSaving(false);
    }
  };

  return (
    <Sheet visible onClose={onClose} title="Edit profile" subtitle={profile.email} footer={<Button title="Save" icon={Save} loading={saving} onPress={save} />}>
      <Alert message={error} />
      <Input label="Name" icon={UserRound} value={name} onChangeText={setName} autoCapitalize="words" maxLength={100} />
      <Input label="Phone number" icon={Phone} value={phone} onChangeText={(v) => setPhone(sanitizePhoneInput(v))} {...phoneInputProps} />
    </Sheet>
  );
};

/** Change password: the current one, then the new one twice. */
export const ChangePasswordSheet: React.FC<{ onClose: () => void; onChanged: () => void }> = ({ onClose, onChanged }) => {
  useTheme();
  const user = useAppSelector((state) => state.auth.user);
  const dispatch = useAppDispatch();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!current) { setError('Enter your current password.'); return; }
    if (next.length < 8) { setError('The new password must be at least 8 characters.'); return; }
    if (next !== confirm) { setError('The new passwords do not match.'); return; }
    if (next === current) { setError('Choose a password different from the current one.'); return; }
    setSaving(true);
    setError('');
    try {
      const { token } = await authService.changePassword({ currentPassword: current, newPassword: next });
      // Other devices are now signed out; this one carries on with the new token.
      if (user && token) dispatch(loginSuccess({ ...user, token }));
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err, 'We could not change your password. Please try again.'));
      setSaving(false);
    }
  };

  return (
    <Sheet visible onClose={onClose} title="Change password" footer={<Button title="Change password" icon={KeyRound} loading={saving} onPress={save} />}>
      <Alert message={error} />
      <Input label="Current password" icon={Lock} value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" textContentType="password" />
      <Input label="New password" icon={KeyRound} value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" textContentType="newPassword" hint="At least 8 characters." />
      <Input label="Confirm new password" icon={KeyRound} value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" textContentType="newPassword" />
    </Sheet>
  );
};

/** Permanently delete the account, confirmed with the password. */
export const DeleteAccountSheet: React.FC<{ onClose: () => void; onDeleted: () => void }> = ({ onClose, onDeleted }) => {
  useTheme();
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  const remove = async () => {
    if (!password) { setError('Enter your password to confirm.'); return; }
    setDeleting(true);
    setError('');
    try {
      await authService.deleteAccount(password);
      onDeleted();
    } catch (err) {
      setError(apiErrorMessage(err, 'We could not delete your account. Please try again.'));
      setDeleting(false);
    }
  };

  return (
    <Sheet
      visible
      onClose={onClose}
      dismissable={!deleting}
      title="Delete account"
      footer={<Button title="Delete my account" icon={Trash2} variant="danger" loading={deleting} onPress={remove} />}
    >
      <View style={{ gap: space.sm, marginBottom: space.lg }}>
        <Text style={type.body}>This permanently deletes your TurfArena account:</Text>
        <Text style={type.small}>· Your name, email and phone are removed and you are logged out.</Text>
        <Text style={type.small}>· Venues keep the record of past bookings, without your details.</Text>
        <Text style={type.small}>· Cancel upcoming bookings first if you want a refund.</Text>
        <Text style={[type.small, { color: colors.danger }]}>This cannot be undone.</Text>
      </View>
      <Alert message={error} />
      <Input label="Password" icon={Lock} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" textContentType="password" />
    </Sheet>
  );
};
