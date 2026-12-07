import React from 'react';
import { ScrollView, View } from 'react-native';
import { FadeIn, Segmented } from '../../../components/ui';
import { space, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { superOverLabel, type Match, type ScoreView } from '../engine/index.ts';
import type { ShownMoment } from '../hooks/useMatchMoment';
import type { MatchMoment, PinnedNotice } from '../moments';
import type { ScoredMatch } from '../types';
import { FeedTab } from './FeedTab';
import { MatchMomentCard } from './moments/MatchMomentCard';
import { PinnedNoticeSlot } from './moments/PinnedNoticeBar';
import { OversTab } from './OversTab';
import { ScorecardTab } from './ScorecardTab';
import { ScoreHeader } from './ScoreHeader';

export type MatchTab = 'score' | 'card' | 'overs' | 'feed';
const TABS: { value: MatchTab; label: string }[] = [
  { value: 'score', label: 'Score' }, { value: 'card', label: 'Card' }, { value: 'overs', label: 'Overs' }, { value: 'feed', label: 'Feed' },
];

/**
 * The match as everyone sees it, for the scorer and for people watching: score header with
 * the ball's moment, free-hit / hat-trick notice, and the Score · Card · Overs · Feed tabs.
 * The Score tab's content (`scoreTab`) differs: crease and panels, with or without actions.
 */
export const MatchBoard: React.FC<{
  record: ScoredMatch;
  match: Match;
  view: ScoreView;
  tab: MatchTab;
  onTab: (tab: MatchTab) => void;
  moment: ShownMoment | null;
  onMomentDone: (moment: MatchMoment) => void;
  notice: PinnedNotice | null;
  reduceMotion: boolean;
  /** Shown above the score (save errors, live status). */
  banner?: React.ReactNode;
  scoreTab: React.ReactNode;
}> = ({ record, match, view, tab, onTab, moment, onMomentDone, notice, reduceMotion, banner, scoreTab }) => {
  useTheme();
  const cardMatches: { label: string; match: Match }[] = [{ label: 'Match', match: record.match }];
  if (record.superOver) cardMatches.push({ label: superOverLabel(record.superOver), match: record.superOver });
  return (
    <>
      <View style={styles.top}>
        {banner}
        <View>
          <ScoreHeader record={record} match={match} view={view} />
          {moment ? <MatchMomentCard key={moment.id} moment={moment} reduceMotion={reduceMotion} onDone={onMomentDone} /> : null}
        </View>
        <PinnedNoticeSlot notice={notice} reduceMotion={reduceMotion} gap={space.sm} />
        <Segmented options={TABS} value={tab} onChange={onTab} style={{ marginTop: space.md }} />
      </View>

      {/* Tabs ease in when they change. */}
      <FadeIn key={tab} style={{ flex: 1 }}>
        {tab === 'score' ? (
          <ScrollView contentContainerStyle={styles.scoreContent} showsVerticalScrollIndicator={false}>
            {scoreTab}
          </ScrollView>
        ) : tab === 'card' ? (
          <ScorecardTab record={record} matches={cardMatches} />
        ) : tab === 'overs' ? (
          <OversTab record={record} match={match} />
        ) : (
          <FeedTab record={record} match={match} />
        )}
      </FadeIn>
    </>
  );
};

const styles = createStyles(() => ({
  top: { paddingHorizontal: space.lg },
  scoreContent: { padding: space.lg, paddingBottom: space.xl },
}));
