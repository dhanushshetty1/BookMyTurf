import React, { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CalendarClock, Coins, LogIn, Play, UserPlus } from 'lucide-react-native';
import { Alert, Button, Display, EmptyState, Input, Loader, Screen, SectionHeader, Segmented, Slash, Stepper, TopBar } from '../../../components/ui';
import { colors, space, type } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { useAppSelector } from '../../../store';
import { formatDayLabel, formatTime } from '../../../utils/format';
import { otherTeam, type TeamName } from '../engine/index.ts';
import { TeamEditor } from '../components/TeamEditor';
import { CoinToss, type TossOutcome } from '../components/toss/CoinToss';
import { MATCH_WINDOW_MINUTES } from '../eligibility';
import { haptic } from '../feedback';
import { useScorableBooking } from '../hooks/useScorableBooking';
import { buildScoredMatch, cleanName, DEFAULT_OVERS, defaultBowlerLimit, MAX_OVERS, setupProblem, type MatchSetupInput } from '../setup';
import { listMatches, saveMatch } from '../storage';
import { PLAYER_NAME_MAX } from '../teams';

type Params = { key?: string; turf?: string; court?: string; start?: string; end?: string };

export default function MatchSetupScreen() {
  useTheme();
  const params = useLocalSearchParams<Params>();
  const router = useRouter();
  const { user, hydrated } = useAppSelector((s) => s.auth);
  const userId = user?.id ?? null;
  // The Bookings tab passes the booking's details; the server confirms them before setup opens.
  const { check, retry } = useScorableBooking(hydrated && !!user, {
    key: params.key, turfName: params.turf, courtName: params.court, startsAt: params.start, endsAt: params.end,
  });
  const booking = check.state === 'ok' ? check.booking : null;
  const [input, setInput] = useState<MatchSetupInput>({
    teams: { Warriors: { name: 'Team A', players: [] }, Hustlers: { name: 'Team B', players: [] } },
    sharedPlayer: '',
    overs: DEFAULT_OVERS,
    maxOversPerBowler: defaultBowlerLimit(DEFAULT_OVERS),
    tossWinner: null,
    tossChoice: null,
  });
  const [bowlerLimitTouched, setBowlerLimitTouched] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [tossOpen, setTossOpen] = useState(false);

  // Always build on the latest state, so quick edits in a row never overwrite each other.
  const update = (patch: (cur: MatchSetupInput) => Partial<MatchSetupInput>) => { setInput((cur) => ({ ...cur, ...patch(cur) })); setError(''); };
  const setTeam = (side: TeamName, team: MatchSetupInput['teams'][TeamName]) => update((cur) => ({ teams: { ...cur.teams, [side]: team } }));
  const setOvers = (overs: number) => update((cur) => ({
    overs,
    maxOversPerBowler: bowlerLimitTouched ? Math.min(cur.maxOversPerBowler, overs) : defaultBowlerLimit(overs),
  }));
  const nameOf = (side: TeamName) => cleanName(input.teams[side].name) || (side === 'Warriors' ? 'Team A' : 'Team B');
  const nameA = nameOf('Warriors');
  const nameB = nameOf('Hustlers');
  const tossTeams = useMemo(() => ({ Warriors: nameA, Hustlers: nameB }), [nameA, nameB]);
  // The animated toss fills in the same two answers as the manual pickers below.
  const onToss = useCallback((toss: TossOutcome) => {
    setTossOpen(false);
    setInput((cur) => ({ ...cur, tossWinner: toss.winner, tossChoice: toss.choice }));
    setError('');
  }, []);
  const closeToss = useCallback(() => setTossOpen(false), []);
  const othersFor = (side: TeamName) => [...input.teams[otherTeam(side)].players, ...(input.sharedPlayer.trim() ? [input.sharedPlayer] : [])];
  const battingFirst = input.tossWinner && input.tossChoice
    ? (input.tossChoice === 'Bat' ? input.tossWinner : otherTeam(input.tossWinner))
    : null;

  const start = async () => {
    if (!booking) return;
    const problem = setupProblem(input);
    if (problem) { setError(problem); return; }
    setSaving(true);
    try {
      const existing = await listMatches(userId);
      const matchNo = existing.filter((m) => m.bookingKey === booking.key).length + 1;
      const record = buildScoredMatch(input, booking, userId, matchNo);
      await saveMatch(record);
      haptic.boundary();
      router.replace({ pathname: '/match/[id]', params: { id: record.id } });
    } catch {
      setError('This phone could not save the match. Free up some space and try again.');
      setSaving(false);
    }
  };

  if (!hydrated || (user && check.state === 'checking')) {
    return <Screen edges={['top', 'bottom']}><TopBar /><Loader message="Checking your booking..." /></Screen>;
  }
  if (!user) {
    return (
      <Screen edges={['top', 'bottom']}>
        <TopBar />
        <EmptyState icon={LogIn} title="Log in to score" message="Matches are scored from your own cricket bookings." action={<Button title="Log in" icon={LogIn} onPress={() => router.push('/login')} />} />
      </Screen>
    );
  }
  if (!booking) {
    return (
      <Screen edges={['top', 'bottom']}>
        <TopBar />
        <EmptyState
          icon={CalendarClock}
          title={check.state === 'error' ? 'Could not check your booking' : 'Scoring is not open'}
          message={check.state === 'error'
            ? 'Check your connection and try again.'
            : `You can score a confirmed cricket booking from ${MATCH_WINDOW_MINUTES} minutes before your slot until ${MATCH_WINDOW_MINUTES} minutes after it.`}
          action={check.state === 'error'
            ? <Button title="Try again" onPress={retry} />
            : <Button title="Back to my bookings" variant="secondary" onPress={() => router.replace('/account')} />}
        />
      </Screen>
    );
  }

  return (
    <Screen
      edges={['top', 'bottom']}
      footer={(
        <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md, backgroundColor: colors.chrome, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Alert message={error} />
          <Button title="Start match" icon={Play} onPress={start} loading={saving} />
        </View>
      )}
    >
      <TopBar />
      <Text style={type.eyebrow}>Match setup</Text>
      <Display size={38} style={{ marginTop: 4, marginLeft: 3 }}>New match</Display>
      <Slash style={{ marginTop: 8, marginLeft: 4 }} />
      <Text style={[type.body, { marginTop: space.md }]}>
        {booking.turfName} · {booking.courtName} · {formatDayLabel(booking.startsAt)}, {formatTime(booking.startsAt)} – {formatTime(booking.endsAt)}
      </Text>

      <SectionHeader eyebrow="Step 1" title="Teams" subtitle="Type each player's name and press return to add the next." style={{ marginTop: space.xl }} />
      <View style={{ gap: space.md }}>
        <TeamEditor tag="Team A" team={input.teams.Warriors} takenNames={othersFor('Warriors')} onChange={(t) => setTeam('Warriors', t)} />
        <TeamEditor tag="Team B" team={input.teams.Hustlers} takenNames={othersFor('Hustlers')} onChange={(t) => setTeam('Hustlers', t)} />
        <Input
          label="Plays for both sides (optional)"
          icon={UserPlus}
          value={input.sharedPlayer}
          onChangeText={(sharedPlayer) => update(() => ({ sharedPlayer }))}
          placeholder="For odd numbers"
          hint="This player bats and bowls for both teams."
          maxLength={PLAYER_NAME_MAX}
          autoCapitalize="words"
        />
      </View>

      <SectionHeader eyebrow="Step 2" title="Format" style={{ marginTop: space.lg }} />
      <Stepper label="Overs per side" value={input.overs} min={1} max={MAX_OVERS} onChange={setOvers} />
      <Stepper
        label="Overs per bowler"
        hint="Most one bowler can bowl."
        value={input.maxOversPerBowler}
        min={1}
        max={input.overs}
        onChange={(maxOversPerBowler) => { setBowlerLimitTouched(true); update(() => ({ maxOversPerBowler })); }}
      />

      <SectionHeader
        eyebrow="Step 3"
        title="Toss"
        subtitle="Toss in the app, or enter the result of a real toss."
        right={<Button title="Toss in app" icon={Coins} variant="ghost" small onPress={() => { haptic.tap(); setTossOpen(true); }} />}
        style={{ marginTop: space.lg }}
      />
      <Text style={[type.label, { marginBottom: space.sm }]}>Won the toss</Text>
      <Segmented
        options={[{ value: 'Warriors', label: nameOf('Warriors') }, { value: 'Hustlers', label: nameOf('Hustlers') }]}
        value={input.tossWinner ?? ''}
        onChange={(tossWinner) => update(() => ({ tossWinner: tossWinner as TeamName }))}
      />
      <Text style={[type.label, { marginTop: space.lg, marginBottom: space.sm }]}>Chose to</Text>
      <Segmented
        options={[{ value: 'Bat', label: 'Bat' }, { value: 'Bowl', label: 'Bowl' }]}
        value={input.tossChoice ?? ''}
        onChange={(tossChoice) => update(() => ({ tossChoice: tossChoice as 'Bat' | 'Bowl' }))}
      />
      {battingFirst ? (
        <Text style={[type.body, { marginTop: space.md, color: colors.accent }]}>{nameOf(battingFirst)} bat first.</Text>
      ) : null}
      {tossOpen ? (
        <CoinToss
          teams={tossTeams}
          venue={`${booking.courtName} · ${booking.turfName}`.toUpperCase()}
          onClose={closeToss}
          onDone={onToss}
        />
      ) : null}
    </Screen>
  );
}
