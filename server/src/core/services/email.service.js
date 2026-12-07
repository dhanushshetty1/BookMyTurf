import { createHash } from 'node:crypto';
import { primaryClientUrl } from '../config/client-origins.js';

const RESEND_API_URL = 'https://api.resend.com/emails';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));

const sendEmail = async ({ to, subject, text, html, idempotencyKey }) => {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) throw new Error('Resend is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL.');

  const response = await fetch(RESEND_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
    },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
    signal: AbortSignal.timeout(10_000)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result?.message || result?.name || `Resend returned HTTP ${response.status}`);
    error.statusCode = response.status;
    throw error;
  }
  if (typeof result?.id !== 'string') throw new Error('Resend did not return an email ID.');
  return result.id;
};

export const sendEmailVerificationCode = async ({ to, name, code }) => {
  const text = `Hello ${name},\n\nYour TurfArena email verification code is ${code}. It expires in 10 minutes. Do not share this code with anyone.`;
  const html = `<p>Hello ${escapeHtml(name)},</p><p>Your TurfArena email verification code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:8px">${escapeHtml(code)}</p><p>This code expires in 10 minutes. Do not share it with anyone.</p>`;
  await sendEmail({ to, subject: 'Your TurfArena verification code', text, html });
};

/** "Forgot password" code. `byAdmin` when the TurfArena team sent it for someone who is locked out. */
export const sendPasswordResetCode = async ({ to, name, code, minutes, byAdmin = false }) => {
  const why = byAdmin
    ? 'The TurfArena team sent you this code so you can set a new password.'
    : 'Someone asked to reset the password for your TurfArena account.';
  const text = `Hello ${name},\n\n${why} Your code is ${code}. It expires in ${minutes} minutes.\n\nSetting a new password signs you out on your other devices. If you did not ask for this, ignore this email: your password stays the same. Never share this code.`;
  const html = `<p>Hello ${escapeHtml(name)},</p><p>${escapeHtml(why)} Your code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:8px">${escapeHtml(code)}</p><p>It expires in ${escapeHtml(minutes)} minutes. Setting a new password signs you out on your other devices.</p><p>If you did not ask for this, ignore this email: your password stays the same. Never share this code.</p>`;
  await sendEmail({ to, subject: 'Your TurfArena password reset code', text, html });
};

export const sendOwnerInvitation = async ({ to, name, turfName, token, expiresAt }) => {
  const clientUrl = primaryClientUrl();
  if (!clientUrl || clientUrl === '*') throw new Error('CLIENT_URL must be a specific web origin to send owner invitations.');
  let registrationUrl;
  try {
    registrationUrl = new URL('/owner/register', clientUrl);
  } catch {
    throw new Error('CLIENT_URL is not a valid web origin.');
  }
  registrationUrl.searchParams.set('token', token);

  const text = `Hello ${name},\n\nYour owner application for ${turfName} has been approved. Complete your account registration using this one-time link:\n${registrationUrl.href}\n\nThis link expires at ${expiresAt.toISOString()}. If you did not request this, you can ignore this message.`;
  const html = `<p>Hello ${escapeHtml(name)},</p><p>Your owner application for <strong>${escapeHtml(turfName)}</strong> has been approved.</p><p><a href="${escapeHtml(registrationUrl.href)}">Complete your TurfArena owner registration</a></p><p>This one-time link expires at ${escapeHtml(expiresAt.toISOString())}. If you did not request this, you can ignore this message.</p>`;
  const key = createHash('sha256').update(`${to}:${token}`).digest('hex');
  await sendEmail({ to, subject: 'Complete your TurfArena owner registration', text, html, idempotencyKey: `owner-invite/${key}` });
};

const formatDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata'
  }).format(date);
};

/** Distinct entry-pass codes: a multi-slot booking shares one code across its slots. */
const entryPassCodes = (bookings = []) => [...new Set(bookings.map((booking) => booking.bookingCode).filter(Boolean))];

const bookingRows = (bookings = []) => {
  // When every slot shares one entry pass it is shown once above the list, not on each line.
  const showCodePerLine = entryPassCodes(bookings).length > 1;
  return bookings.map((booking) => {
    const code = showCodePerLine && booking.bookingCode ? ` (code ${booking.bookingCode})` : '';
    const line = `${booking.courtName || 'Court'}: ${formatDate(booking.startAt)} – ${formatDate(booking.endAt)}${code}`;
    return { text: line, html: `<li>${escapeHtml(line)}</li>` };
  });
};

export const sendEmailNotification = async (notification) => {
  const data = notification.payload || {};
  const subjectByType = {
    BOOKING_CONFIRMED: 'Your TurfArena booking is confirmed',
    PAYMENT_SUCCEEDED: 'Your TurfArena payment was received',
    PAYMENT_FAILED: 'Your TurfArena payment could not be completed',
    BOOKING_CANCELLED: 'Your TurfArena booking was cancelled',
    REFUND_PROCESSED: 'Your TurfArena refund was processed',
    REFUND_FAILED: 'An update about your TurfArena refund',
    BOOKING_RESCHEDULED: 'Your TurfArena booking was moved'
  };
  const subject = subjectByType[notification.type];
  if (!subject) throw new Error(`Unsupported notification type: ${notification.type}`);

  const rows = bookingRows(data.bookings);
  const context = data.turfName ? ` at ${data.turfName}` : '';
  const introByType = {
    BOOKING_CONFIRMED: `Your booking${context} is confirmed.`,
    PAYMENT_SUCCEEDED: data.bookingConfirmed === false
      ? `Your payment was received${context}, but the booking hold expired or was cancelled. The payment is queued for refund processing or reconciliation. We will update you when the provider confirms the outcome.`
      : `We received your payment${context}.`,
    PAYMENT_FAILED: `Your payment${context} failed. The pending booking hold has been released.`,
    BOOKING_CANCELLED: `Your booking${context} was cancelled.`,
    REFUND_PROCESSED: `Your refund${context} has been confirmed as processed by the payment provider.`,
    REFUND_FAILED: `The payment provider reported an issue processing your refund${context}. Our team will reconcile it; this email does not confirm a refund.`,
    BOOKING_RESCHEDULED: `Your booking${context} was moved. Your entry pass stays the same; here is the new time.`,
  };
  const intro = introByType[notification.type];
  const greeting = data.name ? `Hello ${data.name},\n\n` : '';
  const codes = entryPassCodes(data.bookings);
  const passText = codes.length === 1 ? `Entry pass: ${codes[0]}` : '';
  const bookingText = [passText, ...rows.map((row) => row.text)].filter(Boolean).join('\n');
  const amountText = Number.isFinite(Number(data.amount)) ? `Amount: ₹${Number(data.amount).toFixed(2)}` : '';
  const reasonText = data.reason ? `\nDetails: ${data.reason}` : '';
  const text = `${greeting}${intro}${bookingText ? `\n\n${bookingText}` : ''}${amountText ? `\n\n${amountText}` : ''}${reasonText}\n\nTurfArena`;
  const html = `<p>${escapeHtml(greeting.trim() || 'Hello,')}</p><p>${escapeHtml(intro)}</p>${passText ? `<p><strong>${escapeHtml(passText)}</strong></p>` : ''}${rows.length ? `<ul>${rows.map((row) => row.html).join('')}</ul>` : ''}${amountText ? `<p>${escapeHtml(amountText)}</p>` : ''}${reasonText ? `<p>${escapeHtml(reasonText.trim())}</p>` : ''}<p>TurfArena</p>`;
  return await sendEmail({
    to: notification.recipient,
    subject,
    text,
    html,
    idempotencyKey: `notification/${notification.id}`
  });
};
