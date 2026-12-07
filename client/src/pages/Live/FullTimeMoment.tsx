/**
 * "Full time" (mobile/design/more-moments, screen 26): shown once when the match
 * being watched ends. The two totals, who won, the result and the top performer, with Share
 * scorecard and Full scorecard. The app shows the same screen to the scorer and watchers
 * (mobile/src/features/match-scoring/components/FullTimeMoment.tsx).
 */
import { useState } from 'react';
import { ListOrdered, Share2, Trophy } from 'lucide-react';
import { MomentScreen } from '../../components/booking/moments/MomentScreen';
import moment from '../../components/booking/moments/Moment.module.css';
import { initialsOf } from '../../utils/ownerMoments';
import { fullTimeOf, fullTimeShareText, type ScoredMatch } from './cricket';
import styles from './Live.module.css';

export function FullTimeMoment({ record, watchCode, onClose, onScorecard }: { record: ScoredMatch; watchCode: string; onClose: () => void; onScorecard: () => void }) {
  const [notice, setNotice] = useState('');
  const fullTime = fullTimeOf(record);
  if (!fullTime) return null;
  const share = async () => {
    const text = fullTimeShareText(record, fullTime, watchCode, window.location.origin);
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(text);
      setNotice('Scorecard copied.');
    } catch {
      // Closing the share sheet is not an error.
    }
  };
  const court = record.booking.courtName;
  return (
    <MomentScreen
      tone="volt" icon={Trophy} ghost="RESULT"
      chip={`Full time · ${fullTime.totalOvers} ${fullTime.totalOvers === 1 ? 'over' : 'overs'}`}
      title={fullTime.tie ? 'All square' : 'Full time'}
      body={fullTime.tie
        ? `Level on runs${court ? ` on ${court}` : ''}. It may go to a super over.`
        : `${fullTime.winner} took it${court ? ` on ${court}` : ''}. The scorecard is saved, and anyone with the match code can see it.`}
      onClose={onClose}
      notice={notice}
      primary={{ label: 'Share scorecard', icon: Share2, onClick: () => { void share(); } }}
      secondary={[{ label: 'Full scorecard', icon: ListOrdered, onClick: () => { onClose(); onScorecard(); } }]}
    >
      <div className={moment.card}>
        <div className={moment.pad}>
          {fullTime.sides.map((side) => (
            <div key={side.name} className={styles.ftSide}>
              <span className={`${styles.ftInitial} ${side.won ? styles.ftWon : ''}`} aria-hidden="true">{initialsOf(side.name).slice(0, 1)}</span>
              <strong className={`${moment.cardTitle} ${!side.won && !fullTime.tie ? styles.ftQuiet : ''}`}>{side.name}</strong>
              {side.won && <span className={styles.ftTag}>Won</span>}
              <span className={styles.ftScore}>
                <strong className={!side.won && !fullTime.tie ? styles.ftQuiet : undefined}>{side.runs}/{side.wickets}</strong>
                <span className={moment.cardSub}>{side.overs} overs</span>
              </span>
            </div>
          ))}
          {fullTime.result && <p className={styles.ftResult}>{fullTime.result}</p>}
          {fullTime.top && (
            <div className={`${styles.ftSide} ${styles.ftTop}`}>
              <span className={styles.ftInitial} aria-hidden="true">{initialsOf(fullTime.top.name)}</span>
              <div>
                <span className={moment.label}>Top performer</span>
                <strong className={styles.ftTopLine}>{fullTime.top.name}{fullTime.top.line ? ` · ${fullTime.top.line}` : ''}</strong>
              </div>
            </div>
          )}
        </div>
      </div>
    </MomentScreen>
  );
}
