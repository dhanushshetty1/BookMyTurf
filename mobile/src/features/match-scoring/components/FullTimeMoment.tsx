/**
 * "Full time" (design/more-moments, screen 26): shown once when a match ends while
 * it is being scored or watched. The two totals, who won, the result and the top performer, with
 * Share scorecard and Full scorecard. The website's live viewer shows the same screen.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { ArrowRight, ListOrdered, Share2, Trophy } from 'lucide-react-native';
import { WEB_URL } from '../../../lib/config';
import { CardLabel, MomentCard, MomentScreen, cardStyles, type MomentAction } from '../../../components/booking/moments/MomentScreen';
import { colors, createStyles, fonts, space } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { initialsOf } from '../../../utils/ownerMoments';
import { fullTimeOf, fullTimeShareText } from '../fullTime';
import { matchStatus } from '../teams';
import type { ScoredMatch } from '../types';

/**
 * True once, when this match goes from live to finished while the screen is open: a moment after
 * the last ball, so its splash card (the winning six, the last wicket) is seen first.
 */
export function useFullTimeMoment(record: ScoredMatch | null | undefined) {
  const live = record ? matchStatus(record) === 'live' : null;
  const ended = Boolean(record && fullTimeOf(record));
  const wasLive = useRef(live);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const justEnded = wasLive.current === true && live === false && ended;
    wasLive.current = live;
    if (!justEnded) return undefined;
    const timer = setTimeout(() => setShow(true), 1800);
    return () => clearTimeout(timer);
  }, [live, ended]);
  return { show: show && live === false, close: () => setShow(false) };
}

export const FullTimeMoment: React.FC<{
  record: ScoredMatch;
  watchCode?: string | null;
  onClose: () => void;
  onScorecard: () => void;
  /** Offered on a tie, for the scorer. */
  onSuperOver?: () => void;
}> = ({ record, watchCode, onClose, onScorecard, onSuperOver }) => {
  useTheme();
  const fullTime = fullTimeOf(record);
  if (!fullTime) return null;
  const share: MomentAction = { label: 'Share scorecard', icon: Share2, onPress: () => { void Share.share({ message: fullTimeShareText(record, fullTime, watchCode, WEB_URL) }); } };
  const scorecard: MomentAction = { label: 'Full scorecard', icon: ListOrdered, onPress: () => { onClose(); onScorecard(); } };
  const superOver = fullTime.tie && onSuperOver ? { label: 'Play a super over', icon: ArrowRight, onPress: () => { onClose(); onSuperOver(); } } : null;
  const court = record.booking.courtName;
  return (
    <MomentScreen
      tone="volt" icon={Trophy} ghost="RESULT"
      chip={`Full time · ${fullTime.totalOvers} ${fullTime.totalOvers === 1 ? 'over' : 'overs'}`}
      title={fullTime.tie ? 'All square' : 'Full time'}
      body={fullTime.tie
        ? `Level on runs${court ? ` on ${court}` : ''}. ${onSuperOver ? 'Settle it with a super over, or leave it tied.' : 'It may go to a super over.'}`
        : `${fullTime.winner} took it${court ? ` on ${court}` : ''}. The scorecard is saved, and anyone with the match code can see it.`}
      onClose={onClose}
      primary={superOver ?? share}
      secondary={superOver ? [share, scorecard] : [scorecard]}
    >
      <MomentCard>
        <View style={[cardStyles.pad, { gap: space.md }]}>
          {fullTime.sides.map((side) => (
            <View key={side.name} style={styles.side}>
              <View style={[styles.initial, side.won && { backgroundColor: colors.primary }]}>
                <Text style={[styles.initialText, side.won && { color: colors.onAccent }]}>{initialsOf(side.name).slice(0, 1)}</Text>
              </View>
              <Text style={[cardStyles.title, { flexShrink: 1 }, !side.won && !fullTime.tie && { color: colors.inkSoft }]} numberOfLines={1}>{side.name}</Text>
              {side.won ? <View style={cardStyles.badge}><Text style={cardStyles.badgeText}>Won</Text></View> : null}
              <View style={{ flex: 1 }} />
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[styles.score, !side.won && !fullTime.tie && { color: colors.inkSoft }]}>{side.runs}/{side.wickets}</Text>
                <Text style={[cardStyles.sub, { marginTop: 0 }]}>{side.overs} overs</Text>
              </View>
            </View>
          ))}
          {fullTime.result ? <Text style={styles.result}>{fullTime.result}</Text> : null}
          {fullTime.top ? (
            <View style={[styles.side, styles.topRow]}>
              <View style={styles.initial}><Text style={styles.initialText}>{initialsOf(fullTime.top.name)}</Text></View>
              <View style={{ flex: 1 }}>
                <CardLabel>Top performer</CardLabel>
                <Text style={[cardStyles.infoTitle, { marginTop: 2 }]}>{fullTime.top.name}{fullTime.top.line ? ` · ${fullTime.top.line}` : ''}</Text>
              </View>
            </View>
          ) : null}
        </View>
      </MomentCard>
    </MomentScreen>
  );
};

const styles = createStyles(() => ({
  side: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  initial: { width: 36, height: 36, borderRadius: 8, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  initialText: { fontFamily: fonts.condensedItalic, fontSize: 17, color: colors.accent },
  score: { fontFamily: fonts.condensedBlack, fontSize: 28, color: colors.ink },
  result: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.accent, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  topRow: { paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
}));
