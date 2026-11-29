// cricketRules — the Analycket cricket scoring engine, without UI.
//
//   engine     pure rules: processBall / processWicket / undo / innings & match end
//   scorer     stateful wrapper with an undo history (createScorer)
//   views      data for the Score, Card, Overs and Feed tabs

export type * from './types.ts';

export * from './engine.ts';
export * from './scorer.ts';
export * from './dismissal.ts';
export * from './format.ts';
export {
  ballPartnershipExtras, ballTeamRuns, deriveInningsStatsFromBallLog, formatFowOverBall, getBattingCardRows,
  getBowlingCardRows, getInningsFallOfWickets, getInningsPartnerships, getPartnershipShares, inningsCatches,
  isLegalBall, overBallFromLegalCount, touchPartnershipFromMatch,
} from './innings.ts';
export { MILESTONE_STEP, crossedMilestones, describeMilestone, milestoneTitle } from './milestones.ts';
export {
  SUPER_OVER_MAX_BALLS, SUPER_OVER_MAX_WICKETS, applySuperOverToParent, createSuperOver, emptyInnings,
  isSuperOverMode, superOverLabel,
} from './superOver.ts';

export * from './views/ballChip.ts';
export * from './views/score.ts';
export * from './views/card.ts';
export * from './views/overs.ts';
export * from './views/feed.ts';
