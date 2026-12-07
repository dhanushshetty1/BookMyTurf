// The assistant's instructions: prompts/*.md and the help articles in knowledge/*.md.
// They are read once when the server starts and sent as the cached system prompt: the base
// prompt, the role's prompt, then the help articles meant for that role.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { istDate, istLong } from './chat.time.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PROMPTS_DIR = path.join(here, 'prompts');
export const KNOWLEDGE_DIR = path.join(here, 'knowledge');

/** Which help articles and role prompt an account role gets. */
export const audienceOf = (role) => (role === 'USER' ? 'player' : role === 'OWNER' ? 'owner' : 'admin');
const ROLE_LABEL = { USER: 'player', OWNER: 'venue owner', ADMIN: 'staff admin', SUPER_ADMIN: 'super admin' };

const unquote = (value) => (/^(["']).*\1$/.test(value) ? value.slice(1, -1) : value);

/**
 * Front matter of a help article: `key: value`, `key: [a, b]`, or a key followed by `- item` lines.
 * Returns { meta, body }.
 */
export const parseArticle = (text) => {
  const match = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return { meta: {}, body: text.trim() };
  const meta = {};
  let listKey = null;
  for (const line of match[1].split('\n')) {
    const item = line.match(/^\s+-\s+(.+)$/);
    if (item && listKey) { meta[listKey].push(item[1].trim()); continue; }
    const pair = line.match(/^([A-Za-z]+):\s*(.*)$/);
    if (!pair) continue;
    const [, key, raw] = pair;
    if (raw === '') { meta[key] = []; listKey = key; continue; }
    listKey = null;
    meta[key] = raw.startsWith('[') ? raw.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean) : unquote(raw.trim());
  }
  return { meta, body: match[2].trim() };
};

/** Every help article: { file, title, audience: [], covers: [], body }. */
export const loadKnowledge = (dir = KNOWLEDGE_DIR) => fs.readdirSync(dir)
  .filter((file) => file.endsWith('.md'))
  .sort()
  .map((file) => {
    const { meta, body } = parseArticle(fs.readFileSync(path.join(dir, file), 'utf8'));
    return { file, title: meta.title || file, audience: meta.audience || [], covers: meta.covers || [], body };
  });

const read = (file) => fs.readFileSync(path.join(PROMPTS_DIR, file), 'utf8').trim();

let cache = null;
const loaded = () => {
  if (cache) return cache;
  const articles = loadKnowledge();
  const helpFor = (audience) => articles
    .filter((a) => a.audience.includes(audience))
    .map((a) => `## ${a.title}\n\n${a.body}`)
    .join('\n\n');
  cache = {
    base: read('system.md'),
    roles: { player: read('role-player.md'), owner: read('role-owner.md'), admin: read('role-admin.md') },
    help: { player: helpFor('player'), owner: helpFor('owner'), admin: helpFor('admin') },
  };
  return cache;
};

/**
 * The system prompt for a role, as Claude's `system` blocks. It never changes between requests
 * (no times or names in it), so Claude caches it; the last block carries the cache marker.
 */
export const systemFor = (role) => {
  const { base, roles, help } = loaded();
  const audience = audienceOf(role);
  return [
    { type: 'text', text: base },
    { type: 'text', text: roles[audience] },
    { type: 'text', text: `# Help articles (how TurfArena works)\n\nUse these for how-to questions. Numbers that can change (prices, refunds, cutoffs, fees, limits) are not in them on purpose: look those up.\n\n${help[audience]}`, cache_control: { type: 'ephemeral' } },
  ];
};

/**
 * The app's note sent with each message: the current India time and who is asking. It goes in a
 * system message after the person's text, so a person cannot fake it and the cached prompt stays the same.
 */
export const turnNote = (user, now) => `App note (not written by the person): it is now ${istLong(now)} India time (today is ${istDate(now)}). `
  + `The person is signed in as ${user.name ? `${user.name.split(' ')[0]}, ` : ''}a ${ROLE_LABEL[user.role] || 'player'}.`;
