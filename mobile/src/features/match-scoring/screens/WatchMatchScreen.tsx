import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LogIn, Pencil, Radio, Share2 } from 'lucide-react-native';
import { Alert, Badge, Button, EmptyState, FadeIn, IconButton, Loader } from '../../../components/ui';
import { colors, radius, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { useReduceMotion } from '../../../components/ui/useReduceMotion';
import { apiErrorMessage } from '../../../services/api';
import { useAppSelector } from '../../../store';
import { useNow } from '../../../utils/useNow';
import { scoreView } from '../engine/index.ts';
import { CreasePanel } from '../components/CreasePanel';
import { MatchBoard, type MatchTab } from '../components/MatchBoard';
import { MatchShell } from '../components/MatchShell';
import { InningsBreakPanel, ResultPanel } from '../components/MatchStatePanel';
import { FullTimeMoment, useFullTimeMoment } from '../components/FullTimeMoment';
import { ThisOver } from '../components/ThisOver';
import { useMatchMoment } from '../hooks/useMatchMoment';
import { normalizeCode } from '../live/api';
import { continueFromServer } from '../live/liveSync';
import { shareWatchCode } from '../live/share';
import { useWatchMatch } from '../live/useWatchMatch';
import { pinnedNotice } from '../moments';
import { activeMatch, matchStatus, nameOfFor, scoringTarget } from '../teams';

/** "just now", "40s ago", "3 min ago". */
const updatedAgo = (iso: string, now: number) => {
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  return `${Math.round(seconds / 60)} min ago`;
};

/** Watching a match by its code: the scorer's screens, without anything that changes the score. */
export default function WatchMatchScreen() {
  useTheme();
  const router = useRouter();
  const { code: rawCode } = useLocalSearchParams<{ code: string }>();
  const { user, hydrated } = useAppSelector((s) => s.auth);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/watch'));

  if (!hydrated) return <MatchShell onBack={goBack}><Loader message="Loading match..." /></MatchShell>;
  if (!user) {
    return (
      <MatchShell onBack={goBack} title="Watch live">
        <EmptyState icon={LogIn} title="Log in to watch" message="Log in to follow this match ball by ball." action={<Button title="Log in" icon={LogIn} onPress={() => router.push('/login')} />} />
      </MatchShell>
    );
  }
  return <WatchView code={normalizeCode(rawCode ?? '')} userId={user.id} onBack={goBack} />;
}

const WatchView: React.FC<{ code: string | null; userId: string; onBack: () => void }> = ({ code, userId, onBack }) => {
  useTheme();
  const router = useRouter();
  const { match: watched, record, loading, error, stale } = useWatchMatch(code, userId);
  const [tab, setTab] = useState<MatchTab>('score');
  const [continuing, setContinuing] = useState(false);
  const [continueError, setContinueError] = useState('');
  const now = useNow(10_000);
  const reduceMotion = useReduceMotion();

  const match = record ? activeMatch(record) : null;
  const view = useMemo(() => (record && match ? scoreView(match, nameOfFor(record)) : null), [record, match]);
  const fullTime = useFullTimeMoment(record);
  const { moment, dismiss } = useMatchMoment(
    record ? scoringTarget(record) : null,
    record ? `${code}:${record.superOver?.sequence ?? 0}` : null,
    nameOfFor(record ?? { players: {} }),
  );

  if (loading) return <MatchShell onBack={onBack} title="Watch live"><Loader message="Finding the match..." /></MatchShell>;
  if (!watched || !record || !match || !view) {
    return (
      <MatchShell onBack={onBack} title="Watch live">
        <EmptyState icon={Radio} title="Match not available" message={error || 'Could not load this match.'} action={<Button title="Enter another code" variant="secondary" onPress={() => router.replace('/watch')} />} />
      </MatchShell>
    );
  }

  const live = matchStatus(record) === 'live';
  const title = watched.summary.title;
  const nameOf = nameOfFor(record);
  const overNumber = Math.floor((match.innings === 0 ? match.inn1 : match.inn2).balls / 6) + 1;

  const continueHere = async () => {
    setContinuing(true);
    setContinueError('');
    try {
      const id = await continueFromServer(watched, userId);
      router.replace({ pathname: '/match/[id]', params: { id } });
    } catch (e) {
      setContinueError(apiErrorMessage(e, 'Could not continue scoring here. Please try again.'));
      setContinuing(false);
    }
  };

  const banner = (
    <>
      <View style={styles.status} accessibilityLiveRegion="polite">
        <Badge label={live ? 'Live' : 'Result'} tone={live ? 'live' : 'success'} />
        <Text style={[type.small, { flex: 1 }]} numberOfLines={1}>
          {stale ? 'Reconnecting · the score may be behind' : `Updated ${updatedAgo(watched.updatedAt, now)} · code ${watched.code}`}
        </Text>
      </View>
      {watched.isScorer && live ? (
        <View style={styles.scorer}>
          <Text style={[type.small, { color: colors.ink }]}>You are scoring this match. Phone died or switched? Carry on from here.</Text>
          <Button title="Continue scoring on this phone" icon={Pencil} small loading={continuing} onPress={() => { void continueHere(); }} />
          <Alert message={continueError} />
        </View>
      ) : null}
    </>
  );

  return (
    <MatchShell
      onBack={onBack}
      title={title}
      subtitle={`Match ${record.match.matchNo || 1} · ${watched.summary.turfName}`}
      right={<IconButton icon={Share2} label="Share match code" onPress={() => { void shareWatchCode(watched.code, title); }} bg={colors.surfaceHigh} />}
    >
      <MatchBoard
        record={record}
        match={match}
        view={view}
        tab={tab}
        onTab={setTab}
        moment={moment}
        onMomentDone={dismiss}
        notice={pinnedNotice(match, view, nameOf)}
        reduceMotion={reduceMotion}
        banner={banner}
        scoreTab={(
          <FadeIn key={match.phase === 'play' && !live ? 'done' : match.phase} style={{ gap: space.lg }}>
            {match.phase === 'innings_break' ? (
              <InningsBreakPanel record={record} match={match} />
            ) : !live ? (
              <ResultPanel record={record} onScorecard={() => setTab('card')} />
            ) : (
              <>
                <CreasePanel view={view} />
                <ThisOver view={view} overNumber={overNumber} />
              </>
            )}
          </FadeIn>
        )}
      />
      {fullTime.show ? <FullTimeMoment record={record} watchCode={watched.code} onClose={fullTime.close} onScorecard={() => setTab('card')} /> : null}
    </MatchShell>
  );
};

const styles = createStyles(() => ({
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  scorer: { gap: space.sm, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primaryLine, padding: space.md, marginBottom: space.sm },
}));
