// Small pieces every menu step uses. A step answers with a "screen":
//   { title, text, cards, options: [{ label, step, params, kind?, icon? }], input? }
// The apps show one screen at a time with the title in the header; Back is the apps' own (they
// keep the path), so steps list only their own choices.
import { z } from 'zod';
import { istDay, istToUtc } from '../chat.time.js';

/** One menu step: who may open it, its header title, the params it accepts, and the screen it builds. */
export const defineStep = ({ name, title, roles, params = z.object({}), run }) => ({ name, title, roles, params: params.strict(), run });

/** A tappable choice: a row with an arrow (a next step). */
export const option = (label, step, params = {}) => ({ label, step, params });

/** A filter on the same screen (a day, a time of day): a small chip; `selected` marks the one shown. */
export const chip = (label, step, params = {}, selected = false) => ({ label, step, params, kind: 'chip', ...(selected ? { selected: true } : {}) });

/** A main-menu tile. `icon` is a name both apps map to their own icon. */
export const tile = (label, step, params, icon) => ({ label, step, params, kind: 'tile', icon });

/** An inline text box on a screen; its text is sent to `step` as `param`. */
export const textInput = (step, params, param, placeholder, maxLength = 80) => ({ step, params, param, placeholder, maxLength });

export const screen = ({ title = null, text, cards = [], options = [], input = null }) => ({
  ...(title ? { title } : {}), text, cards, options, ...(input ? { input } : {}),
});

export const PAGE_SIZE = 8;

/** One page of a list, and whether there is another. */
export const pageOf = (items, page) => ({
  items: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
  more: items.length > page * PAGE_SIZE,
});

export const list = (items) => items.map((item) => `- ${item}`).join('\n');

export const money = (value) => `Rs ${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export const pageParam = z.coerce.number().int().min(1).max(50).default(1);

/** Builds a card, or leaves it out when it can no longer be shown (slot started, venue closed). */
export const cardOrNull = async (buildCard, input, ctx) => {
  try {
    return await buildCard(input, ctx);
  } catch (error) {
    if (Number.isInteger(error?.status) && error.status < 500) return null;
    throw error;
  }
};

export const cardsOf = async (buildCard, inputs, ctx) => (await Promise.all(inputs.map((input) => cardOrNull(buildCard, input, ctx)))).filter(Boolean);

/** "Sat 28 Nov" from "2026-11-28" (other text is kept as it is). */
export const dayText = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? istDay(istToUtc(value, 12 * 60)) : value);

/** "Court 1 (Football)", or just "Cricket" when the court is named after its sport. */
export const named = (name, sportLabel) => (sportLabel && !String(name).toLowerCase().includes(String(sportLabel).toLowerCase()) ? `${name} (${sportLabel})` : name);
