/**
 * Offer screens for players (design/gate-and-account-moments): "Welcome in" (35) for the
 * platform's new-player offer, and "Unlocked" (36) when a loyalty reward is earned. Each shows
 * once per player (remembered on the phone), one per app start, never on top of another screen.
 * Mounted once in the root layout. The website shows the same screens
 * (client/src/components/offers/PlayerOfferMoments.tsx).
 */
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { ArrowRight, Gift, Star } from 'lucide-react-native';
import { useAppSelector } from '../../store';
import { useAppHealth } from '../../lib/appHealth';
import { offerService, type LoyaltyReward, type VenueOffer } from '../../services/offers';
import { formatDayLabel } from '../../utils/format';
import { ordinal, rewardKey, unlockedReward, welcomeKey, welcomeOffer } from '../../utils/playerMoments';
import { CardLabel, MomentCard, MomentScreen, cardStyles } from '../booking/moments/MomentScreen';
import { colors, createStyles, fonts, space } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

const storageKey = (userId: string) => `turfarena.offerMomentsShown.${userId}`;

type Showing = { kind: 'welcome'; offer: VenueOffer } | { kind: 'reward'; reward: LoyaltyReward };

export const PlayerOfferMoments: React.FC = () => {
  const user = useAppSelector((s) => s.auth.user);
  const health = useAppHealth();
  const userId = user?.role === 'USER' ? user.id : null;
  const [showing, setShowing] = useState<Showing | null>(null);

  // Once per sign-in: look for a welcome offer, then an unlocked reward.
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    (async () => {
      const shown: string[] = JSON.parse((await AsyncStorage.getItem(storageKey(userId))) || '[]');
      const [offers, rewards] = await Promise.all([
        offerService.platformOffers().catch(() => []),
        offerService.myRewards().catch(() => []),
      ]);
      const offer = welcomeOffer(offers, shown);
      const reward = offer ? null : unlockedReward(rewards, shown);
      if (!active || (!offer && !reward)) return;
      await AsyncStorage.setItem(storageKey(userId), JSON.stringify([...shown, offer ? welcomeKey(offer) : rewardKey(reward!)].slice(-50)));
      // Let the home screen settle first.
      setTimeout(() => { if (active) setShowing(offer ? { kind: 'welcome', offer } : { kind: 'reward', reward: reward! }); }, 1200);
    })().catch(() => undefined);
    return () => { active = false; };
  }, [userId]);

  if (!showing || !userId || health.kind !== 'ok') return null;
  const close = () => setShowing(null);
  return showing.kind === 'welcome'
    ? <WelcomeMoment offer={showing.offer} onClose={close} onBook={() => { close(); router.navigate('/turfs'); }} />
    : (
      <RewardMoment
        reward={showing.reward}
        onClose={close}
        onBook={() => {
          close();
          const venue = showing.reward.venue;
          if (venue) router.push({ pathname: '/turf/[id]', params: { id: venue.id } });
          else router.navigate('/turfs');
        }}
      />
    );
};

/** A new player's offer: what comes off, that it's automatic, and three steps to use it. */
const WelcomeMoment: React.FC<{ offer: VenueOffer; onClose: () => void; onBook: () => void }> = ({ offer, onClose, onBook }) => {
  useTheme();
  const off = offer.discount || offer.headline;
  const first = !offer.firstN || offer.firstN === 1 ? 'your first game' : `your first ${offer.firstN} games`;
  return (
    <MomentScreen
      tone="volt" icon={Gift} ghost="HELLO"
      chip="New player offer · added" title="Welcome in"
      body={`${off} comes off ${first}. It's applied at checkout, no code to type.`}
      onClose={onClose}
      primary={{ label: 'Book a game', icon: ArrowRight, onPress: onBook }}
      secondary={[{ label: 'Maybe later', onPress: onClose }]}
    >
      <View style={styles.ticket}>
        <View style={cardStyles.row}>
          <Text style={styles.ticketKind}>{offer.firstN && offer.firstN > 1 ? `Your first ${offer.firstN} games` : 'Your first game'}</Text>
          <View style={styles.tag}><Text style={styles.tagText}>Auto-applied</Text></View>
        </View>
        <Text style={styles.ticketBig} numberOfLines={1} adjustsFontSizeToFit>{off}</Text>
        <Text style={styles.ticketSub}>{['Any venue', offer.endsAt ? `Until ${formatDayLabel(offer.endsAt)}` : null].filter(Boolean).join(' · ')}</Text>
      </View>
      <View style={styles.steps}>
        {['Pick a slot', `Pay ${offer.discount ? offer.discount.replace(/ off.*/, '') : 'less'} less`, 'Show pass, play'].map((step, i) => (
          <View key={step} style={styles.step}>
            <Text style={styles.stepNo}>{String(i + 1).padStart(2, '0')}</Text>
            <Text style={cardStyles.sub}>{step}</Text>
          </View>
        ))}
      </View>
    </MomentScreen>
  );
};

/** A loyalty reward was earned: the card filled, what it's worth and where to use it. */
const RewardMoment: React.FC<{ reward: LoyaltyReward; onClose: () => void; onBook: () => void }> = ({ reward, onClose, onBook }) => {
  useTheme();
  const where = reward.venue ? `at ${reward.venue.name}` : 'at any venue';
  const next = ordinal(reward.everyN + 1);
  return (
    <MomentScreen
      tone="volt" icon={Star} ghost="BONUS"
      chip={`Loyalty reward · ${next} game`} title="Unlocked"
      body={`${reward.everyN} games played ${where}. Your next booking ${reward.venue ? 'there ' : ''}gets ${reward.discount}, applied at checkout.`}
      onClose={onClose}
      primary={{ label: 'Book it now', icon: ArrowRight, onPress: onBook }}
      secondary={[{ label: 'Save it for later', onPress: onClose }]}
    >
      <MomentCard>
        <View style={cardStyles.pad}>
          <View style={cardStyles.row}>
            <CardLabel>Loyalty card</CardLabel>
            <Text style={styles.cardNote}>{reward.everyN} played · {next} rewarded</Text>
          </View>
          <View style={styles.bars} accessibilityLabel={`${reward.inRound} of ${reward.everyN} games played`}>
            {Array.from({ length: Math.min(reward.everyN, 12) }, (_, i) => (
              <View key={i} style={[styles.bar, i < reward.inRound && { backgroundColor: colors.primary, borderColor: colors.primary }]} />
            ))}
          </View>
          <View style={styles.lines}>
            <Line label="Reward" value={reward.discount || reward.headline} />
            <Line label="Where" value={reward.venue?.name || 'Any venue'} />
            <Line label="Use by" value={reward.endsAt ? formatDayLabel(reward.endsAt) : 'No end date'} />
          </View>
        </View>
      </MomentCard>
    </MomentScreen>
  );
};

const Line: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={cardStyles.lineItem}>
    <Text style={cardStyles.sub}>{label}</Text>
    <Text style={[cardStyles.infoTitle, { flexShrink: 1, textAlign: 'right' }]} numberOfLines={1}>{value}</Text>
  </View>
);

const styles = createStyles(() => ({
  ticket: { backgroundColor: colors.primary, borderRadius: 14, padding: 18, gap: 4 },
  ticketKind: { fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.onAccent },
  ticketBig: { fontFamily: fonts.condensedBlack, fontSize: 44, lineHeight: 48, color: colors.onAccent, textTransform: 'uppercase' },
  ticketSub: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.onAccent },
  tag: { backgroundColor: colors.onAccent, borderRadius: 4, paddingHorizontal: 8, height: 22, justifyContent: 'center' },
  tagText: { fontFamily: fonts.bodyBold, fontSize: 10, letterSpacing: 1, textTransform: 'uppercase', color: colors.primary },
  steps: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  step: { flex: 1, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 10, padding: 12 },
  stepNo: { fontFamily: fonts.condensedItalic, fontSize: 20, color: colors.accent },
  cardNote: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.accent },
  bars: { flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 8, borderRadius: 2, borderWidth: 1, borderColor: colors.border, transform: [{ skewX: '-12deg' }] },
  lines: { gap: 8, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
}));
