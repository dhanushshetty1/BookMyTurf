// The tap-first menu: free, instant answers built from the same lookups the AI uses. No AI call,
// nothing saved. The server checks every step against the signed-in role, and every id through
// the lookups (which only ever see the signed-in account's data). Typed text is matched to a step
// first (menu.match.js); when nothing fits, the answer says `unmatched` and the apps ask the AI.
import { EVERYONE } from '../tools/shared.js';
import { defineStep, screen } from './menu.kit.js';
import { ADMIN_STEPS, adminHome } from './menu.admin.js';
import { helpStep } from './menu.help.js';
import { matchText } from './menu.match.js';
import { OWNER_STEPS, ownerHome } from './menu.owner.js';
import { PLAYER_STEPS, playerHome } from './menu.player.js';
import { logger } from '../../../core/config/logger.js';

const homeStep = defineStep({
  name: 'home',
  title: 'Assistant',
  roles: EVERYONE,
  run: async (_params, ctx) => {
    if (ctx.user.role === 'OWNER') return ownerHome(ctx);
    if (ctx.user.role === 'USER') return playerHome(ctx);
    return adminHome(ctx);
  },
});

export const MENU_STEPS = [homeStep, helpStep, ...PLAYER_STEPS, ...OWNER_STEPS, ...ADMIN_STEPS];

const withNotice = (s, notice) => ({ ...s, text: `${notice}\n\n${s.text}` });

export const createMenu = ({ tools, steps = MENU_STEPS, now = () => new Date(), nameOf = async () => null }) => {
  const byName = new Map(steps.map((s) => [s.name, s]));
  if (byName.size !== steps.length) throw new Error('Two menu steps share a name');

  /**
   * The screen for one tap (`step`, `params`) or for typed `text`. Never throws for menu problems:
   * they come back as a screen. Every screen has a `title` for the apps' header.
   */
  const open = async (user, { step = 'home', params = {}, text = null } = {}) => {
    if (text != null) {
      const hit = matchText(text, { role: user.role, now: now() });
      if (hit && byName.get(hit.step)?.roles.includes(user.role)) return { ...await open(user, hit), matched: true };
      const home = await open(user, {});
      return { ...home, text: 'I couldn\'t match that to an option. Here\'s what I can help with:', unmatched: true };
    }
    const shown = await openStep(user, { step, params });
    return { ...shown, title: shown.title || byName.get(shown.step)?.title || 'Assistant' };
  };

  const openStep = async (user, { step, params }) => {
    const def = byName.get(step);
    const showsHome = !def || def.name === 'home' || !def.roles.includes(user.role);
    // The greeting uses the first name (the signed-in account carries only its id and role).
    const name = showsHome && !user.name ? await nameOf(user.id).catch(() => null) : null;
    const ctx = { user: name ? { ...user, name } : user, now: now(), cards: [], tools };
    const home = () => byName.get('home').run({}, ctx);
    // A step from another role (e.g. the account type changed while the panel was open).
    if (!def || !def.roles.includes(user.role)) return { step: 'home', ...withNotice(await home(), 'That option isn\'t available for your account.') };
    const parsed = def.params.safeParse(params ?? {});
    if (!parsed.success) return { step: 'home', ...withNotice(await home(), 'That option has expired. Here is the main menu.') };
    try {
      return { step, ...await def.run(parsed.data, ctx) };
    } catch (error) {
      // Errors meant for people: a booking that is gone, a closed venue, a date past the window.
      if (Number.isInteger(error?.status) && error.status < 500) return { step, ...screen({ text: error.message }) };
      if (error?.timedOut) return { step, failed: true, ...screen({ text: 'That took too long. Please try again.' }) };
      logger.error(`Chat menu step ${step} failed`, error);
      return { step, failed: true, ...screen({ text: 'Sorry, that couldn\'t be loaded right now. Please try again.' }) };
    }
  };

  return { open, steps: byName };
};
