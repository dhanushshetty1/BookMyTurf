// The mobile app's pure-TypeScript cricket code, used as-is so the website shows exactly
// what the scorer's phone shows. Only modules without React Native imports belong here.
export * from '@cricket/engine/index.ts';
export {
  activeMatch, inningsLabel, matchStatus, nameOfFor, resultLine, scoreLine, scoringTarget, teamLabel, withTeamNames,
} from '@cricket/teams.ts';
export { inningsList } from '@cricket/overs.ts';
export { fullTimeOf, fullTimeShareText, type FullTime } from '@cricket/fullTime.ts';
export { toRecord } from '@cricket/records.ts';
export type { ScoredMatch } from '@cricket/types.ts';
