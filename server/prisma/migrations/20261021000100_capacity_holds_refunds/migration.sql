CREATE TYPE "RefundStatus" AS ENUM (
  'PENDING',
  'PROCESSING',
  'PROCESSED',
  'FAILED',
  'RECONCILIATION_REQUIRED'
);
CREATE TYPE "PaymentProvider" AS ENUM ('RAZORPAY', 'MOCK');

CREATE TABLE "CapacityWindow" (
  "id" TEXT NOT NULL,
  "turfId" TEXT NOT NULL,
  "resourceKey" TEXT NOT NULL,
  "startTimeUTC" TIMESTAMP(3) NOT NULL,
  "endTimeUTC" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "CapacityWindow_pkey" PRIMARY KEY ("id")
);

INSERT INTO "CapacityWindow" (
  "id", "turfId", "resourceKey", "startTimeUTC", "endTimeUTC", "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  c."turfId",
  CASE
    WHEN c."sharedCourtGroupId" IS NOT NULL THEN 'shared:' || c."sharedCourtGroupId"
    ELSE 'court:' || c.id
  END,
  s."startTimeUTC",
  MIN(s."endTimeUTC"),
  CURRENT_TIMESTAMP
FROM "Slot" s
JOIN "Court" c ON c.id = s."courtId"
GROUP BY
  c."turfId",
  CASE
    WHEN c."sharedCourtGroupId" IS NOT NULL THEN 'shared:' || c."sharedCourtGroupId"
    ELSE 'court:' || c.id
  END,
  s."startTimeUTC";

ALTER TABLE "Slot" ADD COLUMN "capacityWindowId" TEXT;

UPDATE "Slot" s
SET "capacityWindowId" = cw.id
FROM "Court" c
JOIN "CapacityWindow" cw ON
  cw."turfId" = c."turfId"
  AND cw."resourceKey" = CASE
    WHEN c."sharedCourtGroupId" IS NOT NULL THEN 'shared:' || c."sharedCourtGroupId"
    ELSE 'court:' || c.id
  END
WHERE c.id = s."courtId"
  AND cw."startTimeUTC" = s."startTimeUTC";

ALTER TABLE "Slot" ALTER COLUMN "capacityWindowId" SET NOT NULL;

CREATE UNIQUE INDEX "CapacityWindow_turfId_resourceKey_startTimeUTC_key"
  ON "CapacityWindow"("turfId", "resourceKey", "startTimeUTC");
CREATE INDEX "CapacityWindow_turfId_startTimeUTC_idx"
  ON "CapacityWindow"("turfId", "startTimeUTC");
CREATE INDEX "Slot_capacityWindowId_idx" ON "Slot"("capacityWindowId");

ALTER TABLE "CapacityWindow"
  ADD CONSTRAINT "CapacityWindow_turfId_fkey"
  FOREIGN KEY ("turfId") REFERENCES "Turf"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Slot"
  ADD CONSTRAINT "Slot_capacityWindowId_fkey"
  FOREIGN KEY ("capacityWindowId") REFERENCES "CapacityWindow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Booking" ADD COLUMN "expiresAt" TIMESTAMP(3);
UPDATE "Booking"
SET "expiresAt" = "createdAt" + INTERVAL '5 minutes'
WHERE "bookingStatus" = 'PENDING';
CREATE INDEX "Booking_bookingStatus_expiresAt_idx"
  ON "Booking"("bookingStatus", "expiresAt");

ALTER TABLE "Payment"
  ADD COLUMN "provider" "PaymentProvider" NOT NULL DEFAULT 'RAZORPAY';
UPDATE "Payment"
SET "provider" = 'MOCK'
WHERE "razorpayOrderId" LIKE 'mock_order_%';

CREATE TABLE "Refund" (
  "id" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "providerRefundId" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "amountPaise" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processingStartedAt" TIMESTAMP(3),
  "providerCreatedAt" TIMESTAMP(3),
  "processedAt" TIMESTAMP(3),
  "failureReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Refund_paymentId_key" ON "Refund"("paymentId");
CREATE UNIQUE INDEX "Refund_providerRefundId_key" ON "Refund"("providerRefundId");
CREATE UNIQUE INDEX "Refund_idempotencyKey_key" ON "Refund"("idempotencyKey");
CREATE INDEX "Refund_status_nextAttemptAt_idx" ON "Refund"("status", "nextAttemptAt");

ALTER TABLE "Refund"
  ADD CONSTRAINT "Refund_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
