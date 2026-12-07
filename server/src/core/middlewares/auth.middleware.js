import jwt from 'jsonwebtoken';
import prisma from '../config/db.js';

/**
 * The signed-in user from the request's token: { user } or { status, message, code? } saying
 * why the token is refused. Throws only on database errors.
 */
const userFromToken = async (req) => {
  const authorization = req.headers.authorization;
  const token = typeof authorization === 'string' ? authorization.match(/^Bearer\s+(\S+)$/i)?.[1] : null;
  if (!token) return { status: 401, message: 'Not authorized, no token' };

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return { status: 401, message: 'Not authorized, token failed' };
  }
  if (!decoded || typeof decoded !== 'object' || typeof decoded.id !== 'string') {
    return { status: 401, message: 'Not authorized, token failed' };
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.id },
    select: { id: true, role: true, isActive: true, sessionVersion: true, sessionEndReason: true, sessionEndedAt: true },
  });
  if (!user) return { status: 401, message: 'User associated with this token no longer exists.' };

  // Tokens from before a password change (or an admin's "sign out everywhere") stop working.
  // Tokens issued before session versions existed carry none and count as version 0.
  const tokenVersion = Number.isInteger(decoded.sv) ? decoded.sv : 0;
  if (tokenVersion !== user.sessionVersion) {
    // Why it ended (a password change, or TurfArena support), for the "Signed out" screen.
    return {
      status: 401, message: 'Your session has ended. Log in again.', code: 'SESSION_ENDED',
      reason: user.sessionEndReason || null, endedAt: user.sessionEndedAt || null,
    };
  }
  if (!user.isActive) return { status: 403, message: 'This account has been deactivated.' };
  return { user };
};

export const protect = async (req, res, next) => {
  let found;
  try {
    found = await userFromToken(req);
  } catch (error) {
    return next(error);
  }
  if (!found.user) {
    return res.status(found.status).json({
      message: found.message,
      ...(found.code ? { code: found.code } : {}),
      ...(found.code === 'SESSION_ENDED' ? { reason: found.reason, endedAt: found.endedAt } : {}),
    });
  }
  req.user = found.user;
  return next();
};

/** For pages anyone can open that say more to a signed-in player: sets req.user when the token works. */
export const optionalAuth = async (req, res, next) => {
  if (!req.headers.authorization) return next();
  try {
    const found = await userFromToken(req);
    if (found.user) req.user = found.user;
    return next();
  } catch (error) {
    return next(error);
  }
};

export const authorizeOwnerOrAdmin = (req, res, next) => {
  if (req.user && ['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(req.user.role)) {
    next();
  } else {
    res.status(403).json({ message: 'Not authorized as an owner or admin' });
  }
};

export const authorizeAdmin = (req, res, next) => {
  if (req.user && ['ADMIN', 'SUPER_ADMIN'].includes(req.user.role)) return next();
  return res.status(403).json({ message: 'Not authorized as an administrator' });
};

export const authorizeSuperAdmin = (req, res, next) => {
  if (req.user?.role === 'SUPER_ADMIN') return next();
  return res.status(403).json({ message: 'Not authorized as a super administrator' });
};
