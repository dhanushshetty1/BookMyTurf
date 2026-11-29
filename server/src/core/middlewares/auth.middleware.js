import jwt from 'jsonwebtoken';
import prisma from '../config/db.js';

export const protect = async (req, res, next) => {
  const authorization = req.headers.authorization;
  const token = typeof authorization === 'string' ? authorization.match(/^Bearer\s+(\S+)$/i)?.[1] : null;
  if (!token) return res.status(401).json({ message: 'Not authorized, no token' });

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }
  if (!decoded || typeof decoded !== 'object' || typeof decoded.id !== 'string') {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }

  try {
    req.user = await prisma.user.findUnique({
      where: { id: decoded.id },
      select: { id: true, role: true, isActive: true, sessionVersion: true },
    });
  } catch (error) {
    return next(error);
  }

  if (!req.user) {
    return res.status(401).json({ message: 'User associated with this token no longer exists.' });
  }

  // Tokens from before a password change (or an admin's "sign out everywhere") stop working.
  // Tokens issued before session versions existed carry none and count as version 0.
  const tokenVersion = Number.isInteger(decoded.sv) ? decoded.sv : 0;
  if (tokenVersion !== req.user.sessionVersion) {
    return res.status(401).json({ message: 'Your session has ended. Log in again.', code: 'SESSION_ENDED' });
  }

  if (!req.user.isActive) {
    return res.status(403).json({ message: 'This account has been deactivated.' });
  }

  return next();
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
