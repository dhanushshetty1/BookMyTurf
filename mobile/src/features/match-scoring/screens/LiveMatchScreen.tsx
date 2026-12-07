import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { CircleOff, MoreHorizontal, Radio, Share2 } from 'lucide-react-native';
import { Alert, Button, ConfirmDialog, EmptyState, FadeIn, IconButton, Loader, Sheet } from '../../../components/ui';
import { colors, space, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { apiErrorMessage } from '../../../services/api';
import { useAppSelector } from '../../../store';
import { bowlingTeamIds, otherTeam, scoreView } from '../engine/index.ts';
import { CreasePanel } from '../components/CreasePanel';
import { ExtraSheet } from '../components/ExtraSheet';
import { LiveShareBar } from '../components/LiveShareBar';
import { MatchBoard, type MatchTab } from '../components/MatchBoard';
import { MatchShell as Shell } from '../components/MatchShell';
import { InningsBreakPanel, ResultPanel } from '../components/MatchStatePanel';
import { FullTimeMoment, useFullTimeMoment } from '../components/FullTimeMoment';
import { PlayerPrompt } from '../components/PlayerPrompt';
import { ScorePad } from '../components/ScorePad';
import { ThisOver } from '../components/ThisOver';
import { WicketSheet } from '../components/WicketSheet';
import { haptic } from '../feedback';
import { applyExtra, applyWicket, nextPlayerNeed, type ExtraEntry, type ExtraKind, type WicketEntry } from '../flow';
import { useMatchMoment } from '../hooks/useMatchMoment';
import { useMatchScorer } from '../hooks/useMatchScorer';
import { useReduceMotion } from '../../../components/ui/useReduceMotion';
import { pinnedNotice } from '../moments';
import { continueFromCode } from '../live/liveSync';
import { shareWatchCode } from '../live/share';
import { useLiveShare } from '../live/useLiveShare';
import { activeMatch, matchStatus, nameOfFor, resultLine, scoreLine, scoringTarget, teamLabel } from '../teams';

const KEEP_AWAKE_TAG = 'live-scoring';

export default function LiveMatchScreen() {
  useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, hydrated } = useAppSelector((s) => s.auth);
  const loaded = useMatchScorer(id, user?.id ?? null);
  // Matches are per account: another login on this phone gets "not found", even from a link.
  const mine = !!loaded.record && loaded.record.userId === (user?.id ?? null);
  const record = mine ? loaded.record : null;
  const { scorer, saveError, startSuperOver, reload } = loaded;
  const loadState = !hydrated ? 'loading' : loaded.loadState;
  const liveShare = useLiveShare(record?.id);
  const [loadingLatest, setLoadingLatest] = useState(false);
  const [latestError, setLatestError] = useState('');
  const [tab, setTab] = useState<MatchTab>('score');
  const [extra, setExtra] = useState<ExtraKind | null>(null);
  const [wicketOpen, setWicketOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const match = record ? activeMatch(record) : null;
  const live = record ? matchStatus(record) === 'live' : false;
  const fullTime = useFullTimeMoment(record);
  const view = useMemo(() => (record && match ? scoreView(match, nameOfFor(record)) : null), [record, match]);
  // Splash cards follow the match the scorer drives (a finished super over included).
  const { moment, dismiss } = useMatchMoment(
    record ? scoringTarget(record) : null,
    record ? `${record.id}:${record.superOver?.sequence ?? 0}` : null,
    nameOfFor(record ?? { players: {} }),
  );
  const reduceMotion = useReduceMotion();

  // A scorer looks away between balls; the screen must not sleep mid-over.
  useEffect(() => {
    if (!live) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    return () => { deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined); };
  }, [live]);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/account'));

  if (loadState === 'loading') return <Shell onBack={goBack}><Loader message="Loading match..." /></Shell>;
  if (!record || !match || !view || !scorer) {
    return (
      <Shell onBack={goBack}>
        <EmptyState title="Match not found" message="It may have been scored on another phone or under another account." action={<Button title="Back to my bookings" onPress={() => router.replace('/account')} />} />
      </Shell>
    );
  }

  const nameOf = nameOfFor(record);
  const sideName = (side: 'batting' | 'bowling') => teamLabel(record, side === 'batting' ? match.battingTeam : otherTeam(match.battingTeam));
  const need = nextPlayerNeed(match, nameOf, sideName);
  const fielders = bowlingTeamIds(match).map((pid) => ({ id: pid, label: nameOf(pid), meta: pid === match.currentBowler ? 'Bowler' : undefined }));
  const overNumber = Math.floor((match.innings === 0 ? match.inn1 : match.inn2).balls / 6) + 1;
  const notice = pinnedNotice(match, view, nameOf);
  const closeMoment = () => { if (moment) dismiss(moment); };
  const title = `${record.teamNames.Warriors} vs ${record.teamNames.Hustlers}`;

  const onRuns = (runs: number) => {
    (runs >= 4 ? haptic.boundary : haptic.tap)();
    scorer.runs(runs);
  };
  const onExtra = (entry: ExtraEntry) => {
    setExtra(null);
    haptic.tap();
    applyExtra(scorer, entry);
  };
  const onWicket = (entry: WicketEntry) => {
    setWicketOpen(false);
    haptic.wicket();
    applyWicket(scorer, match, entry);
  };
  const onPick = (pid: string) => {
    if (!need) return;
    haptic.tap();
    if (need.role === 'bowler') scorer.selectBowler(pid);
    else scorer.selectBatter(need.role, pid);
  };
  const onUndo = () => { haptic.undo(); scorer.undo(); };
  const shareScore = () => {
    setMenuOpen(false);
    const status = resultLine(record) || 'Live';
    Share.share({ message: `${title} at ${record.booking.turfName}\n${scoreLine(record)}\n${status}` }).catch(() => undefined);
  };
  const shareLive = () => {
    setMenuOpen(false);
    if (liveShare.code) void shareWatchCode(liveShare.code, title);
  };
  // Another phone of this account scored since: carry on from the server's copy.
  const loadLatest = async () => {
    if (!liveShare.code) return;
    setLoadingLatest(true);
    setLatestError('');
    try {
      await continueFromCode(liveShare.code, user?.id ?? null);
      reload();
    } catch (error) {
      setLatestError(apiErrorMessage(error, 'Could not load the latest score. Please try again.'));
    } finally {
      setLoadingLatest(false);
    }
  };

  const scoring = match.phase === 'play';
  // The dock eases in each time it changes between the keypad and a player prompt.
  const dock = tab === 'score' && scoring ? (
    need ? (
      <FadeIn key={`pick-${need.role}`}>
        <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <PlayerPrompt need={need} onPick={onPick} onUndo={onUndo} canUndo={scorer.canUndo} />
        </ScrollView>
      </FadeIn>
    ) : (
      <FadeIn key="pad" style={{ gap: space.md }}>
        <ThisOver view={view} overNumber={overNumber} />
        <ScorePad
          onRuns={onRuns}
          onExtra={(kind) => { haptic.tap(); closeMoment(); setExtra(kind); }}
          onOut={() => { haptic.tap(); closeMoment(); setWicketOpen(true); }}
          onUndo={onUndo}
          onSwap={() => { haptic.tap(); closeMoment(); scorer.swapStrike(); }}
          canUndo={scorer.canUndo}
          canSwap={view.canSwap}
        />
      </FadeIn>
    )
  ) : null;

  return (
    <Shell
      onBack={goBack}
      title={title}
      subtitle={`Match ${record.match.matchNo || 1} · ${record.booking.turfName}`}
      right={<IconButton icon={MoreHorizontal} label="Match options" onPress={() => setMenuOpen(true)} bg={colors.surfaceHigh} />}
    >
      <MatchBoard
        record={record}
        match={match}
        view={view}
        tab={tab}
        onTab={setTab}
        moment={moment}
        onMomentDone={dismiss}
        notice={notice}
        reduceMotion={reduceMotion}
        banner={(
          <>
            <Alert message={saveError || latestError} />
            <LiveShareBar state={liveShare} onShare={shareLive} onLoadLatest={() => { void loadLatest(); }} loadingLatest={loadingLatest} />
          </>
        )}
        scoreTab={(
          // The innings-break / result panels ease in when they change.
          <FadeIn key={match.phase === 'play' && !live ? 'done' : match.phase}>
            {match.phase === 'innings_break' ? (
              <InningsBreakPanel record={record} match={match} onStart={() => { haptic.tap(); scorer.startSecondInnings(); }} onUndo={onUndo} canUndo={scorer.canUndo} />
            ) : !live ? (
              <ResultPanel
                record={record}
                onSuperOver={() => { haptic.tap(); startSuperOver(); }}
                onScorecard={() => setTab('card')}
                onDone={() => router.replace('/account')}
                onUndo={onUndo}
                canUndo={scorer.canUndo}
              />
            ) : (
              <CreasePanel view={view} />
            )}
          </FadeIn>
        )}
      />

      {dock ? <View style={styles.dock}>{dock}</View> : null}

      <ExtraSheet kind={extra} fielders={fielders} onClose={() => setExtra(null)} onSubmit={onExtra} />
      <WicketSheet visible={wicketOpen} view={view} fielders={fielders} onClose={() => setWicketOpen(false)} onSubmit={onWicket} />

      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title="Match options" subtitle="Every ball is saved on this phone as you score, and sent to people watching.">
        <View style={{ gap: space.md }}>
          {liveShare.code ? <Button title={`Share live code · ${liveShare.code}`} icon={Radio} onPress={shareLive} /> : null}
          <Button title="Share score" icon={Share2} variant="secondary" onPress={shareScore} />
          {live ? <Button title="End match now" icon={CircleOff} variant="danger" onPress={() => { setMenuOpen(false); setConfirmEnd(true); }} /> : null}
        </View>
      </Sheet>
      <ConfirmDialog
        visible={confirmEnd}
        title="End this match?"
        message="The match is saved as abandoned, with no result. You can still view the scorecard."
        confirmLabel="End match"
        cancelLabel="Keep scoring"
        onConfirm={() => { setConfirmEnd(false); scorer.abandon(); }}
        onCancel={() => setConfirmEnd(false)}
      />
      {fullTime.show ? (
        <FullTimeMoment
          record={record}
          watchCode={liveShare.code}
          onClose={fullTime.close}
          onScorecard={() => setTab('card')}
          onSuperOver={() => { haptic.tap(); startSuperOver(); }}
        />
      ) : null}
    </Shell>
  );
}

const styles = createStyles(() => ({
  dock: { backgroundColor: colors.chrome, borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm },
}));
