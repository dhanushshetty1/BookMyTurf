-- CreateEnum
CREATE TYPE "CancelledBy" AS ENUM ('PLAYER', 'VENUE', 'ADMIN', 'SYSTEM');

-- AlterEnum
ALTER TYPE "EmailNotificationType" ADD VALUE 'BOOKING_RESCHEDULED';

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelledBy" "CancelledBy",
ADD COLUMN     "checkedInAt" TIMESTAMP(3),
ADD COLUMN     "movedFromCourtName" TEXT,
ADD COLUMN     "movedFromStartUTC" TIMESTAMP(3),
ADD COLUMN     "rescheduleCount" INTEGER NOT NULL DEFAULT 0;

