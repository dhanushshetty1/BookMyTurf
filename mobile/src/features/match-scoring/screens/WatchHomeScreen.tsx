import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Hash, LogIn, Radio } from 'lucide-react-native';
import { Alert, Button, Display, EmptyState, Input, Screen, SectionHeader, Slash, TopBar } from '../../../components/ui';
import { colors, space, type } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { useAppSelector } from '../../../store';
import { SavedMatchRow } from '../components/SavedMatchRow';
import { liveMatchApi, normalizeCode, type MySharedMatch } from '../live/api';
import { summaryRow } from '../live/payload';
import { listWatched, type WatchedEntry } from '../live/watched';

/** Watch a match: type its code, or reopen one watched before (and, for scorers, their own). */
export default function WatchHomeScreen() {
  useTheme();
  const router = useRouter();
  const { user, hydrated } = useAppSelector((s) => s.auth);
  const userId = user?.id ?? null;
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [watched, setWatched] = useState<WatchedEntry[]>([]);
  const [mine, setMine] = useState<MySharedMatch[]>([]);

  useFocusEffect(useCallback(() => {
    if (!userId) return undefined;
    let alive = true;
    listWatched(userId).then((list) => { if (alive) setWatched(list); }, () => undefined);
    // Quietly empty when offline: typing a code still works.
    liveMatchApi.mine().then((list) => { if (alive) setMine(list); }, () => undefined);
    return () => { alive = false; };
  }, [userId]));

  const open = (value: string) => router.push({ pathname: '/watch/[code]', params: { code: value } });
  const submit = () => {
    const normalized = normalizeCode(code);
    if (!normalized) { setError('Match codes are 6 letters and numbers, like K7M4QX.'); return; }
    setError('');
    open(normalized);
  };

  if (hydrated && !user) {
    return (
      <Screen edges={['top', 'bottom']}>
        <TopBar />
        <EmptyState icon={LogIn} title="Log in to watch" message="Log in, then enter the match code the scorer shared." action={<Button title="Log in" icon={LogIn} onPress={() => router.push('/login')} />} />
      </Screen>
    );
  }

  // Matches this account shares are listed under "Your matches", not twice.
  const mineCodes = new Set(mine.map((m) => m.code));
  const others = watched.filter((w) => !mineCodes.has(w.code));

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar />
      <Text style={type.eyebrow}>Cricket</Text>
      <Display size={40} style={{ marginTop: 6, marginLeft: 3 }}>Watch</Display>
      <Display size={40} color={colors.accent} style={{ marginLeft: 3 }}>live.</Display>
      <Slash style={{ marginTop: 10, marginLeft: 4 }} />
      <Text style={[type.body, { marginTop: space.lg, marginBottom: space.lg }]}>
        Enter the code from the person scoring the match to follow it ball by ball.
      </Text>
      <Alert message={error} />
      <Input
        label="Match code"
        icon={Hash}
        value={code}
        onChangeText={(v) => { setCode(v.toUpperCase()); if (error) setError(''); }}
        placeholder="K7M4QX"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={8}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button title="Watch match" icon={Radio} onPress={submit} />

      {mine.length ? (
        <View style={{ marginTop: space.xl }}>
          <SectionHeader title="Your matches" subtitle="Matches you scored. Open one to share its code or carry on scoring on this phone." />
          {mine.map((m) => (
            <SavedMatchRow key={m.code} match={summaryRow(m.code, m.summary, m.updatedAt)} onPress={() => open(m.code)} />
          ))}
        </View>
      ) : null}
      {others.length ? (
        <View style={{ marginTop: space.xl }}>
          <SectionHeader title="Recently watched" />
          {others.map((w) => (
            <SavedMatchRow key={w.code} match={summaryRow(w.code, w.summary, w.updatedAt)} onPress={() => open(w.code)} />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}
