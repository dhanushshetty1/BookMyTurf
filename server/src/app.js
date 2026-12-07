import express from 'express';
import cors from 'cors';
import compression from 'compression';
import dotenv from 'dotenv';
import authRoutes from './modules/auth/auth.routes.js';
import turfRoutes from './modules/turf/turf.routes.js';
import bookingRoutes from './modules/booking/booking.routes.js';
import paymentRoutes from './modules/payment/payment.routes.js';
import { razorpayWebhook } from './modules/payment/payment.controller.js';
import systemRoutes from './modules/system/system.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import ownerOnboardingRoutes from './modules/owner-onboarding/owner-onboarding.routes.js';
import liveMatchRoutes, { isWatchRequest } from './modules/live-match/live-match.routes.js';
import offerRoutes from './modules/offer/offer.routes.js';
import chatRoutes from './modules/chat/chat.routes.js';
import { errorHandler } from './core/middlewares/error.middleware.js';
import { appVersionGate } from './core/middlewares/app-version.middleware.js';
import { apiRateLimits, createMemoryStore, startRateLimitSweeper } from './core/middlewares/rate-limit.middleware.js';
import prisma from './core/config/db.js';
import { clientOrigins } from './core/config/client-origins.js';
import { requestLogger } from './core/config/logger.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../.env') });

const app = express();
app.disable('x-powered-by');
const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);
if (Number.isSafeInteger(trustProxyHops) && trustProxyHops > 0) {
  app.set('trust proxy', trustProxyHops);
}

app.use(requestLogger);

const isProduction = process.env.NODE_ENV === 'production';
app.use((_req, res, next) => {
  // Production is served only over HTTPS (the load balancer redirects HTTP), so browsers may
  // remember that for a year.
  if (isProduction) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  next();
});

// Compress JSON and text responses (images are already compressed and are left alone).
// The assistant's streamed replies are left uncompressed: compression would hold text back until
// a buffer fills, and the reply would arrive in lumps instead of as it is written.
app.use(compression({
  filter: (req, res) => !String(res.getHeader('Content-Type') || '').startsWith('text/event-stream') && compression.filter(req, res),
}));

// Browsers may call the API only from the website (CLIENT_URL, one or several origins). The app
// sends no Origin header, so CORS doesn't apply to it.
const allowedOrigins = clientOrigins();
app.use(cors({
  origin: allowedOrigins.length === 0 ? '*' : allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-App-Version'],
  exposedHeaders: ['X-Request-Id', 'X-Total-Count', 'X-Older-Cursor', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset', 'Retry-After']
}));
app.post('/api/payments/razorpay/webhook', express.raw({ type: 'application/json', limit: '1mb' }), razorpayWebhook);
// A whole cricket match is uploaded after each ball: a 50-over match can pass 100kb.
app.use('/api/live-matches', express.json({ limit: '600kb' }));
app.use(express.json({ limit: '100kb' }));

// Per-IP request limits for the API (after the Razorpay webhook, which is never limited).
const rateLimitStore = createMemoryStore();
startRateLimitSweeper(rateLimitStore);
app.use('/api', ...apiRateLimits({ store: rateLimitStore, exempt: isWatchRequest }));
// Old app versions are told to update (the status check stays open so they can still ask).
app.use('/api', (req, res, next) => (req.path === '/system/status' ? next() : appVersionGate(req, res, next)));

app.use('/api/auth', authRoutes);
app.use('/api/turfs', turfRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/owner-onboarding', ownerOnboardingRoutes);
app.use('/api/live-matches', liveMatchRoutes);
app.use('/api/offers', offerRoutes);
app.use('/api/chat', chatRoutes);
// Uploaded files get random names and never change, so browsers and apps may keep them for a year.
// With S3 storage (always in production) images are served from S3_PUBLIC_BASE_URL instead.
if (process.env.UPLOAD_STORAGE !== 's3') app.use('/uploads', express.static(path.join(__dirname, '../uploads'), { maxAge: '365d', immutable: true, index: false }));

app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ status: 'OK', database: 'ready' });
  } catch {
    res.set('Cache-Control', 'no-store');
    return res.status(503).json({ status: 'NOT_READY', database: 'unavailable' });
  }
});

// Global error handler
app.use(errorHandler);

export default app;
