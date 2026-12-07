import { clientOrigins } from './client-origins.js';

const required = (name) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required production environment variable: ${name}`);
  return value;
};

const isPlaceholder = (value) => /^(your[_ -]|replace[_ -]|changeme|change[_ -]me|placeholder|test[_ -])/i.test(value)
  || value.includes('your_super_secret_jwt_key_here');

export const validateProductionConfig = () => {
  const uploadStorage = process.env.UPLOAD_STORAGE || 'local';
  if (!['local', 's3'].includes(uploadStorage)) throw new Error('UPLOAD_STORAGE must be local or s3');
  const commissionPercent = Number(process.env.PLATFORM_COMMISSION_PERCENT || 3);
  if (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) {
    throw new Error('PLATFORM_COMMISSION_PERCENT must be between 0 and 100');
  }
  let s3PublicUrl;
  if (uploadStorage === 's3') {
    required('AWS_REGION');
    required('S3_BUCKET');
    try {
      s3PublicUrl = new URL(required('S3_PUBLIC_BASE_URL'));
      if (!['http:', 'https:'].includes(s3PublicUrl.protocol)) throw new Error();
    } catch {
      throw new Error('S3_PUBLIC_BASE_URL must be an absolute HTTP(S) URL');
    }
  }
  if (process.env.NODE_ENV !== 'production') return;

  const jwtSecret = required('JWT_SECRET');
  if (Buffer.byteLength(jwtSecret, 'utf8') < 32 || isPlaceholder(jwtSecret)) {
    throw new Error('JWT_SECRET must be a non-placeholder secret of at least 32 bytes in production');
  }

  const otpSecret = required('EMAIL_OTP_SECRET');
  if (Buffer.byteLength(otpSecret, 'utf8') < 32 || isPlaceholder(otpSecret)) {
    throw new Error('EMAIL_OTP_SECRET must be a non-placeholder secret of at least 32 bytes in production');
  }
  const resendApiKey = required('RESEND_API_KEY');
  if (!/^re_[A-Za-z0-9_]+$/.test(resendApiKey)) throw new Error('RESEND_API_KEY is not a valid Resend API key');
  const resendFromEmail = required('RESEND_FROM_EMAIL');
  if (/[\r\n]/.test(resendFromEmail) || !/^[^<>\s]+@[^<>\s]+\.[^<>\s]+$/.test(resendFromEmail.match(/<([^>]+)>/)?.[1] || resendFromEmail)) {
    throw new Error('RESEND_FROM_EMAIL must be a valid verified sender email address');
  }

  const databaseUrl = required('DATABASE_URL');
  let database;
  try {
    database = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL in production');
  }
  if (!['postgres:', 'postgresql:'].includes(database.protocol)
    || ['localhost', '127.0.0.1', '::1'].includes(database.hostname)
    || ['password', 'password123', 'changeme', 'your_password'].includes(database.password.toLowerCase())) {
    throw new Error('DATABASE_URL must point to a configured production PostgreSQL database');
  }

  if (process.env.PAYMENT_MODE !== 'RAZORPAY') {
    throw new Error('PAYMENT_MODE must be RAZORPAY in production');
  }
  const razorpayKeyId = required('RAZORPAY_KEY_ID');
  if (!/^rzp_live_/.test(razorpayKeyId) || /your|placeholder|test/i.test(razorpayKeyId)) {
    throw new Error('RAZORPAY_KEY_ID must be a live-mode key in production');
  }
  const razorpaySecret = required('RAZORPAY_KEY_SECRET');
  if (isPlaceholder(razorpaySecret) || /^your[_ -]/i.test(razorpaySecret)) {
    throw new Error('RAZORPAY_KEY_SECRET must be a configured live-mode secret in production');
  }
  const webhookSecret = required('RAZORPAY_WEBHOOK_SECRET');
  if (isPlaceholder(webhookSecret)) throw new Error('RAZORPAY_WEBHOOK_SECRET must not be a placeholder');
  if (process.env.RAZORPAY_AUTOMATIC_CAPTURE_CONFIRMED !== 'true') {
    throw new Error('Confirm automatic payment capture in the Razorpay Dashboard and set RAZORPAY_AUTOMATIC_CAPTURE_CONFIRMED=true');
  }

  required('CLIENT_URL');
  for (const origin of clientOrigins()) {
    try {
      if (new URL(origin).protocol !== 'https:') throw new Error();
    } catch {
      throw new Error('CLIENT_URL must be an HTTPS URL (or several, separated by commas) in production');
    }
  }

  if (uploadStorage !== 's3') throw new Error('UPLOAD_STORAGE must be s3 in production');
  const awsRegion = required('AWS_REGION');
  const bucket = required('S3_BUCKET');
  if (isPlaceholder(awsRegion) || isPlaceholder(bucket)) {
    throw new Error('AWS_REGION and S3_BUCKET must be configured production values');
  }
  if (s3PublicUrl.protocol !== 'https:' || ['localhost', '127.0.0.1'].includes(s3PublicUrl.hostname)) {
    throw new Error('S3_PUBLIC_BASE_URL must be an HTTPS URL in production');
  }
};
