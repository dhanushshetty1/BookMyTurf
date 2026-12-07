// Player cancellation refunds, set by the super admin as steps: cancelling at least N hours before
// the game refunds P% of what was paid. Owners and admins cancelling always refund in full.
import prisma from '../../core/config/db.js';
import { httpError } from '../../core/utils/http-error.js';

export const MAX_REFUND_STEPS = 6;
export const MAX_STEP_HOURS = 720;

/** The saved steps, most hours first. No steps means a full refund until the cancel cutoff. */
export const getRefundSteps = async (client = prisma) => (await client.refundStep.findMany({ orderBy: { hoursBefore: 'desc' } }))
  .map(({ hoursBefore, percent }) => ({ hoursBefore, percent }));

/** The percent refunded when cancelling `hoursBefore` hours before the game. */
export const refundPercentFor = (steps, hoursBefore) => {
  if (!steps.length) return 100;
  const step = [...steps].sort((a, b) => b.hoursBefore - a.hoursBefore).find((s) => hoursBefore >= s.hoursBefore);
  return step ? step.percent : 0;
};

/** Steps that make sense: up to six, distinct hours, and earlier cancelling never refunds less. Returns them sorted, or throws. */
export const checkRefundSteps = (steps) => {
  if (!Array.isArray(steps) || steps.length > MAX_REFUND_STEPS) throw httpError(400, `Use up to ${MAX_REFUND_STEPS} refund steps.`);
  const clean = steps.map((step) => ({ hoursBefore: Number(step?.hoursBefore), percent: Number(step?.percent) }));
  for (const { hoursBefore, percent } of clean) {
    if (!Number.isFinite(hoursBefore) || hoursBefore < 0 || hoursBefore > MAX_STEP_HOURS || Math.round(hoursBefore * 2) !== hoursBefore * 2) {
      throw httpError(400, `Hours before the game must be between 0 and ${MAX_STEP_HOURS}, in half hours.`);
    }
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw httpError(400, 'Refund percent must be a whole number from 0 to 100.');
  }
  const sorted = clean.sort((a, b) => b.hoursBefore - a.hoursBefore);
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].hoursBefore === sorted[i - 1].hoursBefore) throw httpError(400, 'Each step needs different hours.');
    if (sorted[i].percent > sorted[i - 1].percent) throw httpError(400, 'Cancelling earlier must never refund less than cancelling later.');
  }
  return sorted;
};

/** Replaces every step at once. */
export const saveRefundSteps = async (steps, client = prisma) => {
  const sorted = checkRefundSteps(steps);
  await client.$transaction([
    client.refundStep.deleteMany({}),
    ...(sorted.length ? [client.refundStep.createMany({ data: sorted })] : []),
  ]);
  return sorted;
};

const hoursText = (hours) => {
  if (hours === 0) return 'the game starts';
  if (hours >= 48 && hours % 24 === 0) return `${hours / 24} days before the game`;
  return `${hours} hour${hours === 1 ? '' : 's'} before the game`;
};

/** The policy in words, for players: "Full refund until 24 hours before the game", ... */
export const describeRefundPolicy = (steps, cutoffMinutes) => {
  const cutoff = cutoffMinutes ? `Cancel up to ${cutoffMinutes >= 120 && cutoffMinutes % 60 === 0 ? `${cutoffMinutes / 60} hours` : `${cutoffMinutes} minutes`} before the game.` : 'Cancel any time before the game starts.';
  if (!steps.length) return [`Full refund when you cancel. ${cutoff}`];
  const sorted = [...steps].sort((a, b) => b.hoursBefore - a.hoursBefore);
  const lines = sorted.map((step) => {
    const what = step.percent >= 100 ? 'Full refund' : step.percent > 0 ? `${step.percent}% refund` : 'No refund';
    return step.hoursBefore === 0 ? `${what} until the game starts` : `${what} if you cancel ${hoursText(step.hoursBefore)} or earlier`;
  });
  if (sorted.at(-1).hoursBefore > 0) lines.push('No refund after that');
  lines.push(cutoff);
  return lines;
};
