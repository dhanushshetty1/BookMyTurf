import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Bell } from 'lucide-react-native';
import { Button, Card } from '../ui';
import { colors, space, type } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { useAppSelector } from '../../store';
import { openNotificationChoice, useNotificationStatus } from '../../lib/pushNotifications';

const DISMISSED_KEY = 'turfarena.ownerNotifyNudgeDismissed';

/**
 * On the owner's Today view, until they decide: offer a notification for every new booking.
 * Shown only while the phone can still ask; "Not now" hides it on this phone.
 */
export const NotifyNudge: React.FC = () => {
  useTheme();
  const userId = useAppSelector((s) => s.auth.user?.id);
  const [status, refresh] = useNotificationStatus();
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(DISMISSED_KEY).then((v) => { if (alive) setDismissed(v === 'true'); }, () => { if (alive) setDismissed(false); });
    return () => { alive = false; };
  }, []);

  if (status !== 'ask' || dismissed !== false) return null;
  const notNow = () => { setDismissed(true); void AsyncStorage.setItem(DISMISSED_KEY, 'true'); };
  return (
    <Card style={{ marginTop: space.md }}>
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
        <Bell size={20} color={colors.accent} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.h3}>Hear about every new booking</Text>
          <Text style={type.small}>Get a notification on this phone as soon as a player books.</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
        <Button small title="Turn on" onPress={() => { void openNotificationChoice(userId).then(refresh); }} style={{ flex: 1 }} />
        <Button small title="Not now" variant="ghost" onPress={notNow} style={{ flex: 1 }} />
      </View>
    </Card>
  );
};
