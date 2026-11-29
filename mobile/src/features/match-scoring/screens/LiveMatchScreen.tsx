import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, Share, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { ArrowLeft, CircleOff, MoreHorizontal, Share2 } from 'lucide-react-native';
import { Alert, Button, ConfirmDialog, EmptyState, FadeIn, GlowBackground, IconButton, Loader, Segmented, Sheet } from '../../../components/ui';
import { colors, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { useAppSelector } from '../../../store';
import { bowlingTeamIds, otherTeam, scoreView, superOverLabel, type Match } from '../engine/index.ts';
import { CreasePanel } from '../components/CreasePanel';
import { ExtraSheet } from '../components/ExtraSheet';
import { FeedTab } from '../components/FeedTab';
import { InningsBreakPanel, ResultPanel } from '../components/MatchStatePanel';
import { MatchMomentCard } from '../components/moments/MatchMomentCard';
import { PinnedNoticeSlot } from '../components/moments/PinnedNoticeBar';
import { OversTab } from '../components/OversTab';
import { PlayerPrompt } from '../components/PlayerPrompt';
import { ScoreHeader } from '../components/ScoreHeader';
import { ScorecardTab } from '../components/ScorecardTab';
import { ScorePad } from '../components/ScorePad';
import { ThisOver } from '../components/ThisOver';
import { WicketSheet } from '../components/WicketSheet';
import { haptic } from '../feedback';
import { applyExtra, applyWicket, nextPlayerNeed, type ExtraEntry, type ExtraKind, type WicketEntry } from '../flow';
import { useMatchMoment } from '../hooks/useMatchMoment';
import { useMatchScorer } from '../hooks/useMatchScorer';
import { useReduceMotion } from '../../../components/ui/useReduceMotion';
import { pinnedNotice } from '../moments';
import { activeMatch, matchStatus, nameOfFor, resultLine, scoreLine, scoringTarget, teamLabel } from '../teams';

type Tab = 'score' | 'card' | 'overs' | 'feed';
const TABS: { value: Tab; label: string }[] = [
  { value: 'score', label: 'Score' }, { value: 'card', label: 'Card' }, { value: 'overs', label: 'Overs' }, { value: 'feed', label: 'Feed' },
];
const KEEP_AWAKE_TAG = 'live-scoring';

export default function LiveMatchScreen() {
  useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, hydrated } = useAppSelector((s) => s.auth);
  const loaded = useMatchScorer(id);
  // Matches are per account: another login on this phone gets "not found", even from a link.
  const mine = !!loaded.record && loaded.record.userId === (user?.id ?? null);
  const record = mine ? loaded.record : null;
  const { scorer, saveError, startSuperOver } = loaded;
  const loadState = !hydrated ? 'loading' : loaded.loadState;
  const [tab, setTab] = useState<Tab>('score');
  const [extra, setExtra] = useState<ExtraKind | null>(null);
  const [wicketOpen, setWicketOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const match = record ? activeMatch(record) : null;
  const live = record ? matchStatus(record) === 'live' : false;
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
  const cardMatches: { label: string; match: Match }[] = [{ label: 'Match', match: record.match }];
  if (record.superOver) cardMatches.push({ label: superOverLabel(record.superOver), match: record.superOver });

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
    Share.share({ message: `${record.teamNames.Warriors} vs ${record.teamNames.Hustlers} at ${record.booking.turfName}\n${scoreLine(record)}\n${status}` }).catch(() => undefined);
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
      title={`${record.teamNames.Warriors} vs ${record.teamNames.Hustlers}`}
      subtitle={`Match ${record.match.matchNo || 1} · ${record.booking.turfName}`}
      right={<IconButton icon={MoreHorizontal} label="Match options" onPress={() => setMenuOpen(true)} bg={colors.surfaceHigh} />}
    >
      <View style={styles.top}>
        <Alert message={saveError} />
        <View>
          <ScoreHeader record={record} match={match} view={view} />
          {moment ? <MatchMomentCard key={moment.id} moment={moment} reduceMotion={reduceMotion} onDone={dismiss} /> : null}
        </View>
        <PinnedNoticeSlot notice={notice} reduceMotion={reduceMotion} gap={space.sm} />
        <Segmented options={TABS} value={tab} onChange={setTab} style={{ marginTop: space.md }} />
      </View>

      {/* Tabs, and the score tab's innings-break / result panels, ease in when they change. */}
      <FadeIn key={tab} style={{ flex: 1 }}>
        {tab === 'score' ? (
          <ScrollView contentContainerStyle={styles.scoreContent} showsVerticalScrollIndicator={false}>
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
          </ScrollView>
        ) : tab === 'card' ? (
          <ScorecardTab record={record} matches={cardMatches} />
        ) : tab === 'overs' ? (
          <OversTab record={record} match={match} />
        ) : (
          <FeedTab record={record} match={match} />
        )}
      </FadeIn>

      {dock ? <View style={styles.dock}>{dock}</View> : null}

      <ExtraSheet kind={extra} fielders={fielders} onClose={() => setExtra(null)} onSubmit={onExtra} />
      <WicketSheet visible={wicketOpen} view={view} fielders={fielders} onClose={() => setWicketOpen(false)} onSubmit={onWicket} />

      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title="Match options" subtitle="Every ball is saved on this phone as you score.">
        <View style={{ gap: space.md }}>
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
    </Shell>
  );
}

/** Full-height frame: back button, title and an optional action, then the screen's content. */
const Shell: React.FC<{ onBack: () => void; title?: string; subtitle?: string; right?: React.ReactNode; children: React.ReactNode }> = ({ onBack, title, subtitle, right, children }) => {
  useTheme();
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <GlowBackground height={360} />
      <View style={styles.bar}>
        <IconButton icon={ArrowLeft} label="Go back" onPress={onBack} bg={colors.surfaceHigh} />
        <View style={{ flex: 1 }}>
          {title ? <Text style={type.h3} numberOfLines={1}>{title}</Text> : null}
          {subtitle ? <Text style={type.small} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </SafeAreaView>
  );
};

const styles = createStyles(() => ({
  screen: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md },
  top: { paddingHorizontal: space.lg },
  scoreContent: { padding: space.lg, paddingBottom: space.xl },
  dock: { backgroundColor: colors.chrome, borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm },
}));
