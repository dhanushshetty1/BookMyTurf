ALTER TABLE "User"
  ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "emailOtpHash" TEXT,
  ADD COLUMN "emailOtpExpiresAt" TIMESTAMP(3),
  ADD COLUMN "emailOtpAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "emailOtpLastSentAt" TIMESTAMP(3);

-- Existing accounts predate email verification and remain trusted.
UPDATE "User" SET "emailVerifiedAt" = "createdAt" WHERE "emailVerifiedAt" IS NULL;

ALTER TABLE "Booking" ADD COLUMN "guestEmail" TEXT;

CREATE TYPE "EmailOutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED');
CREATE TYPE "EmailNotificationType" AS ENUM (
  'BOOKING_CONFIRMED',
  'PAYMENT_SUCCEEDED',
  'PAYMENT_FAILED',
  'BOOKING_CANCELLED',
  'REFUND_PROCESSED',
  'REFUND_FAILED'
);

CREATE TABLE "EmailOutbox" (
  "id" TEXT NOT NULL,
  "eventKey" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "type" "EmailNotificationType" NOT NULL,
  "payload" JSONB,
  "status" "EmailOutboxStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processingStartedAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "providerEmailId" TEXT,
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmailOutbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EmailOutbox_eventKey_key" ON "EmailOutbox"("eventKey");
CREATE INDEX "EmailOutbox_status_nextAttemptAt_idx" ON "EmailOutbox"("status", "nextAttemptAt");
