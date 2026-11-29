// The coin toss before a match (design: mobile/design/coin-toss).
import { otherTeam, type TeamName } from './engine/index.ts';

export type CoinSide = 'heads' | 'tails';

export const flipCoin = (random: () => number = Math.random): CoinSide => (random() < 0.5 ? 'heads' : 'tails');

/** The calling side wins when the coin lands the way they called it. */
export const tossWinner = (caller: TeamName, call: CoinSide, landed: CoinSide): TeamName =>
  (call === landed ? caller : otherTeam(caller));
