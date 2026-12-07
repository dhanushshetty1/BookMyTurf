/**
 * Offer screens for players (mobile/design/gate-and-account-moments): "Welcome in" (35) for the
 * platform's new-player offer, and "Unlocked" (36) when a loyalty reward is earned. Each shows
 * once per player (remembered in this browser), one per visit. Mounted once in App. The app shows
 * the same screens (mobile/src/components/offers/PlayerOfferMoments.tsx).
 */
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Gift, Star } from 'lucide-react';
import type { RootState } from '../../store';
import { offerService, type LoyaltyReward, type VenueOffer } from '../../services/offerService';
import { formatDayLabel } from '../../utils/formatDate';
import { ordinal, rewardKey, unlockedReward, welcomeKey, welcomeOffer } from '../../utils/playerMoments';
import { useServerHealth } from '../../features/health/serverHealth';
import { MomentScreen } from '../booking/moments/MomentScreen';
import momentStyles from '../booking/moments/Moment.module.css';
import styles from './PlayerOfferMoments.module.css';

const storageKey = (userId: string) => `turfarena.offerMomentsShown.${userId}`;

const readShown = (userId: string): string[] => {
  try {
    const list = JSON.parse(localStorage.getItem(storageKey(userId)) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

type Showing = { kind: 'welcome'; offer: VenueOffer } | { kind: 'reward'; reward: LoyaltyReward };

export default function PlayerOfferMoments() {
  const user = useSelector((state: RootState) => state.auth.user);
  const health = useServerHealth();
  const navigate = useNavigate();
  const userId = user?.role === 'USER' ? user.id : null;
  const [showing, setShowing] = useState<Showing | null>(null);

  // Once per sign-in: look for a welcome offer, then an unlocked reward.
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    let timer = 0;
    void (async () => {
      const shown = readShown(userId);
      const [offers, rewards] = await Promise.all([
        offerService.platformOffers().catch(() => [] as VenueOffer[]),
        offerService.myRewards().catch(() => [] as LoyaltyReward[]),
      ]);
      const offer = welcomeOffer(offers, shown);
      const reward = offer ? null : unlockedReward(rewards, shown);
      if (!active || (!offer && !reward)) return;
      try { localStorage.setItem(storageKey(userId), JSON.stringify([...shown, offer ? welcomeKey(offer) : rewardKey(reward!)].slice(-50))); } catch { /* private mode */ }
      // Let the page settle first.
      timer = window.setTimeout(() => setShowing(offer ? { kind: 'welcome', offer } : { kind: 'reward', reward: reward! }), 1200);
    })();
    return () => { active = false; window.clearTimeout(timer); };
  }, [userId]);

  if (!showing || !userId || health !== 'ok') return null;
  const close = () => setShowing(null);
  if (showing.kind === 'welcome') {
    return <WelcomeMoment offer={showing.offer} onClose={close} onBook={() => { close(); navigate('/turfs'); }} />;
  }
  const venue = showing.reward.venue;
  return <RewardMoment reward={showing.reward} onClose={close} onBook={() => { close(); navigate(venue ? `/turfs/${venue.id}` : '/turfs'); }} />;
}

/** A new player's offer: what comes off, that it's automatic, and three steps to use it. */
function WelcomeMoment({ offer, onClose, onBook }: { offer: VenueOffer; onClose: () => void; onBook: () => void }) {
  const off = offer.discount || offer.headline;
  const first = !offer.firstN || offer.firstN === 1 ? 'your first game' : `your first ${offer.firstN} games`;
  return (
    <MomentScreen
      tone="volt" icon={Gift} ghost="HELLO"
      chip="New player offer · added" title="Welcome in"
      body={`${off} comes off ${first}. It's applied at checkout, no code to type.`}
      onClose={onClose}
      primary={{ label: 'Book a game', icon: ArrowRight, onClick: onBook }}
      secondary={[{ label: 'Maybe later', onClick: onClose }]}
    >
      <div className={styles.ticket}>
        <div className={styles.ticketHead}>
          <span className={styles.ticketKind}>{offer.firstN && offer.firstN > 1 ? `Your first ${offer.firstN} games` : 'Your first game'}</span>
          <span className={styles.tag}>Auto-applied</span>
        </div>
        <strong className={styles.ticketBig}>{off}</strong>
        <span className={styles.ticketSub}>{['Any venue', offer.endsAt ? `Until ${formatDayLabel(offer.endsAt)}` : null].filter(Boolean).join(' · ')}</span>
      </div>
      <ol className={styles.steps}>
        {['Pick a slot', `Pay ${offer.discount ? offer.discount.replace(/ off.*/, '') : 'less'} less`, 'Show pass, play'].map((step, i) => (
          <li key={step}><strong>{String(i + 1).padStart(2, '0')}</strong>{step}</li>
        ))}
      </ol>
    </MomentScreen>
  );
}

/** A loyalty reward was earned: the card filled, what it's worth and where to use it. */
function RewardMoment({ reward, onClose, onBook }: { reward: LoyaltyReward; onClose: () => void; onBook: () => void }) {
  const where = reward.venue ? `at ${reward.venue.name}` : 'at any venue';
  const next = ordinal(reward.everyN + 1);
  const lines: [string, string][] = [
    ['Reward', reward.discount || reward.headline],
    ['Where', reward.venue?.name || 'Any venue'],
    ['Use by', reward.endsAt ? formatDayLabel(reward.endsAt) : 'No end date'],
  ];
  return (
    <MomentScreen
      tone="volt" icon={Star} ghost="BONUS"
      chip={`Loyalty reward · ${next} game`} title="Unlocked"
      body={`${reward.everyN} games played ${where}. Your next booking ${reward.venue ? 'there ' : ''}gets ${reward.discount}, applied at checkout.`}
      onClose={onClose}
      primary={{ label: 'Book it now', icon: ArrowRight, onClick: onBook }}
      secondary={[{ label: 'Save it for later', onClick: onClose }]}
    >
      <div className={momentStyles.card}>
        <div className={momentStyles.pad}>
          <div className={momentStyles.row}>
            <span className={momentStyles.label}>Loyalty card</span>
            <span className={styles.cardNote}>{reward.everyN} played · {next} rewarded</span>
          </div>
          <div className={styles.bars} role="img" aria-label={`${reward.inRound} of ${reward.everyN} games played`}>
            {Array.from({ length: Math.min(reward.everyN, 12) }, (_, i) => <i key={i} className={i < reward.inRound ? styles.barOn : ''} />)}
          </div>
          <div className={styles.lines}>
            {lines.map(([label, value]) => (
              <div key={label} className={momentStyles.lineItem}><span>{label}</span><strong>{value}</strong></div>
            ))}
          </div>
        </div>
      </div>
    </MomentScreen>
  );
}
