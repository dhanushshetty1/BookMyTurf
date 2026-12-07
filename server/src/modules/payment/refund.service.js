import * as refundRepo from './refund.repo.js';
import { logger } from '../../core/config/logger.js';

const API_ROOT = 'https://api.razorpay.com/v1';
const getMaxAttempts = () => Math.max(1, Number(process.env.REFUND_MAX_ATTEMPTS) || 5);
const getBaseRetryMs = () => Math.max(1, Number(process.env.REFUND_RETRY_BASE_SECONDS) || 10) * 1000;
const RECONCILIATION_INTERVAL_MS = 60 * 60_000;

const authHeader = () => {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    throw new Error('Razorpay API credentials are not configured');
  }
  return `Basic ${Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64')}`;
};

const providerRequest = async (url, options = {}) => {
  const response = await fetch(`${API_ROOT}${url}`, {
    ...options,
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: authHeader(),
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body?.error?.description || `Razorpay API returned ${response.status}`);
    error.statusCode = response.status;
    error.providerBody = body;
    throw error;
  }
  return body;
};

const mapProviderStatus = (status) => {
  if (status === 'processed') return 'PROCESSED';
  if (status === 'failed') return 'FAILED';
  return 'PENDING';
};

const toDate = (seconds) => seconds ? new Date(Number(seconds) * 1000) : null;

const fetchMatchingProviderRefund = async (refund) => {
  const result = await providerRequest(`/payments/${encodeURIComponent(refund.payment.razorpayPaymentId)}/refunds?count=100`);
  return result.items?.find((item) => item.receipt === refund.id) || null;
};

const saveProviderRefund = async (refund, providerRefund) => {
  const status = mapProviderStatus(providerRefund.status);
  return await refundRepo.updateRefundJob(refund.id, {
    providerRefundId: providerRefund.id,
    status,
    providerCreatedAt: toDate(providerRefund.created_at),
    processedAt: status === 'PROCESSED' ? new Date() : null,
    failureReason: status === 'FAILED' ? (providerRefund.failure_reason || 'Razorpay refund failed') : null,
    // Reconcile provider-confirmed failures periodically. Do not immediately
    // POST again: an extra provider refund could pay the customer twice.
    nextAttemptAt: status === 'PENDING'
      ? new Date(Date.now() + 60_000)
      : status === 'FAILED'
        ? new Date(Date.now() + RECONCILIATION_INTERVAL_MS)
        : new Date()
  });
};

const retryDelay = (attemptCount) => Math.min(60 * 60_000, getBaseRetryMs() * (2 ** Math.max(0, attemptCount - 1)));

const deferOrReconcile = async (refund, error) => {
  const needsManualReconciliation = refund.attemptCount >= getMaxAttempts();
  return await refundRepo.updateRefundJob(refund.id, {
    status: needsManualReconciliation ? 'RECONCILIATION_REQUIRED' : 'PENDING',
    failureReason: error.message,
    nextAttemptAt: new Date(Date.now() + (needsManualReconciliation ? 60 * 60_000 : retryDelay(refund.attemptCount)))
  });
};

const processRefund = async (refund) => {
  // After bounded POST retries, keep reconciling provider state without issuing new refund requests.
  if (refund.attemptCount > getMaxAttempts()) {
    try {
      const existing = await fetchMatchingProviderRefund(refund);
      if (existing) return await saveProviderRefund(refund, existing);
      return await refundRepo.updateRefundJob(refund.id, {
        status: 'RECONCILIATION_REQUIRED',
        failureReason: 'Razorpay has no matching refund record; manual reconciliation is required',
        nextAttemptAt: new Date(Date.now() + 6 * 60 * 60_000)
      });
    } catch (error) {
      return await refundRepo.updateRefundJob(refund.id, {
        status: 'RECONCILIATION_REQUIRED',
        failureReason: `Could not reconcile refund with Razorpay: ${error.message}`,
        nextAttemptAt: new Date(Date.now() + 60 * 60_000)
      });
    }
  }

  try {
    const existing = await fetchMatchingProviderRefund(refund);
    if (existing) return await saveProviderRefund(refund, existing);
  } catch (error) {
    return await deferOrReconcile(refund, error);
  }

  try {
    const providerRefund = await providerRequest(
      `/payments/${encodeURIComponent(refund.payment.razorpayPaymentId)}/refund`,
      {
        method: 'POST',
        headers: { 'X-Refund-Idempotency': refund.idempotencyKey },
        body: JSON.stringify({
          amount: refund.amountPaise,
          receipt: refund.id,
          notes: {
            ...(refund.payment.bookingId ? { bookingId: refund.payment.bookingId } : {}),
            ...(refund.payment.bookingGroupId ? { bookingGroupId: refund.payment.bookingGroupId } : {})
          }
        })
      }
    );
    return await saveProviderRefund(refund, providerRefund);
  } catch (error) {
    // The same key and identical body make a retry safe even if the prior response was lost.
    // Reconcile once now, then persist a retry/reconciliation deadline.
    try {
      const existing = await fetchMatchingProviderRefund(refund);
      if (existing) return await saveProviderRefund(refund, existing);
    } catch (reconcileError) {
      error.message = `${error.message}; provider refund lookup also failed: ${reconcileError.message}`;
    }
    return await deferOrReconcile(refund, error);
  }
};

export const processDueRefunds = async () => {
  const refunds = await refundRepo.claimRefundJobs();
  for (const refund of refunds) {
    try {
      await processRefund(refund);
    } catch (error) {
      logger.error('Refund processing failed', error, { refundId: refund.id });
      await deferOrReconcile(refund, error).catch((updateError) => {
        logger.error('Refund state could not be saved', updateError, { refundId: refund.id });
      });
    }
  }
};
