/**
 * Which offer screen a signed-in player sees (design/gate-and-account-moments 35–36): "Welcome in"
 * for the platform's new-player offer, and "Unlocked" when a loyalty reward is earned. Each shows
 * once. The website has the same file (client/src/utils/playerMoments.ts).
 */

type OfferLike = { id: string; kind: string; fromPlatform: boolean };
type RewardLike = { id: string; unlocked: boolean; earned: number };

/** What the screens remember so each shows once: the offer, and for a reward which one it was. */
export const welcomeKey = (offer: { id: string }) => `welcome:${offer.id}`;
export const rewardKey = (reward: { id: string; earned: number }) => `reward:${reward.id}:${reward.earned}`;

/** The platform's new-player offer, if the player can still get it and hasn't seen the screen. */
export const welcomeOffer = <O extends OfferLike>(offers: O[], shown: string[]): O | null =>
  offers.find((o) => o.kind === 'NEW_PLAYER' && o.fromPlatform && !shown.includes(welcomeKey(o))) ?? null;

/** A loyalty reward waiting to be used that the player hasn't been told about. */
export const unlockedReward = <R extends RewardLike>(rewards: R[], shown: string[]): R | null =>
  rewards.find((r) => r.unlocked && !shown.includes(rewardKey(r))) ?? null;

/** 1 → "1st", 2 → "2nd", 11 → "11th", 23 → "23rd". */
export const ordinal = (n: number) => {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] || 'th';
  return `${n}${suffix}`;
};
