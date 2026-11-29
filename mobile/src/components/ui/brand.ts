import { currentScheme } from './theme';

const MARK_DARK = require('../../../assets/ta-mark.png');
const MARK_LIGHT = require('../../../assets/ta-mark-light.png'); // night T, turf-green A

/** The TurfArena mark for the current theme. Read while rendering. */
export const brandMark = (): number => (currentScheme() === 'light' ? MARK_LIGHT : MARK_DARK);
