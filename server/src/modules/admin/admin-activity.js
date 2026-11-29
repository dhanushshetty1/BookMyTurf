// The admin activity log: one row per change an admin makes from the admin dashboard.
import prisma from '../../core/config/db.js';

/** Who did it, for the log: the acting admin's id and current name. */
export const actorFor = async (actorId, client = prisma) => {
  const user = await client.user.findUnique({ where: { id: actorId }, select: { name: true } });
  return { id: actorId, name: user?.name || 'Unknown admin' };
};

/**
 * Record one admin change. Pass the transaction client when the change runs in one, so the
 * change and its log row commit together. `details` must never hold passwords or secrets.
 */
export const recordAdminAction = (client, actor, { action, targetType, targetId = null, summary, details = undefined }) =>
  client.adminAction.create({
    data: { actorId: actor.id, actorName: actor.name, action, targetType, targetId, summary, ...(details ? { details } : {}) },
  });

/** Run `change`, then log it (the log is written only when the change succeeds). */
export const withAdminLog = async (actorId, describe, change) => {
  const actor = await actorFor(actorId);
  const result = await change();
  const entry = typeof describe === 'function' ? describe(result) : describe;
  await recordAdminAction(prisma, actor, entry);
  return result;
};
