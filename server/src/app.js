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
import { errorHandler } from './core/middlewares/error.middleware.js';
import { apiRateLimits, createMemoryStore, startRateLimitSweeper } from './core/middlewares/rate-limit.middleware.js';
import prisma from './core/config/db.js';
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

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  next();
});

// Compress JSON and text responses (images are already compressed and are left alone).
app.use(compression());

app.use(cors({
  origin: process.env.CLIENT_URL || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['X-Total-Count', 'X-Older-Cursor', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset', 'Retry-After']
}));
app.post('/api/payments/razorpay/webhook', express.raw({ type: 'application/json', limit: '1mb' }), razorpayWebhook);
app.use(express.json({ limit: '100kb' }));

// Per-IP request limits for the API (after the Razorpay webhook, which is never limited).
const rateLimitStore = createMemoryStore();
startRateLimitSweeper(rateLimitStore);
app.use('/api', ...apiRateLimits({ store: rateLimitStore }));

app.use('/api/auth', authRoutes);
app.use('/api/turfs', turfRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/owner-onboarding', ownerOnboardingRoutes);
// Uploaded files get random names and never change, so browsers and apps may keep them for a year.
app.use('/uploads', express.static(path.join(__dirname, '../uploads'), { maxAge: '365d', immutable: true, index: false }));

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
