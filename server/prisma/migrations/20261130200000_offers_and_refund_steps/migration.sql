-- CreateEnum
CREATE TYPE "OfferKind" AS ENUM ('COUPON', 'LOYALTY', 'NEW_PLAYER', 'HAPPY_HOURS', 'LONG_BOOKING');

-- CreateEnum
CREATE TYPE "OfferFunder" AS ENUM ('PLATFORM', 'OWNER');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('FLAT', 'PERCENT');

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "discountAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "discountFundedBy" "OfferFunder";

-- AlterTable
ALTER TABLE "BookingGroup" ADD COLUMN     "discountAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "discountFundedBy" "OfferFunder",
ADD COLUMN     "offerCode" TEXT,
ADD COLUMN     "offerId" TEXT,
ADD COLUMN     "offerTitle" TEXT;

-- CreateTable
CREATE TABLE "Offer" (
    "id" TEXT NOT NULL,
    "kind" "OfferKind" NOT NULL,
    "fundedBy" "OfferFunder" NOT NULL,
    "turfId" TEXT,
    "title" TEXT NOT NULL,
    "code" TEXT,
    "showCode" BOOLEAN NOT NULL DEFAULT true,
    "discountType" "DiscountType" NOT NULL,
    "discountValue" DOUBLE PRECISION NOT NULL,
    "maxDiscount" DOUBLE PRECISION,
    "minAmount" DOUBLE PRECISION,
    "everyN" INTEGER,
    "firstN" INTEGER,
    "daysOfWeek" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "startMinute" INTEGER,
    "endMinute" INTEGER,
    "minHours" DOUBLE PRECISION,
    "sports" "CourtType"[] DEFAULT ARRAY[]::"CourtType"[],
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "totalLimit" INTEGER,
    "perPlayerLimit" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "blockedByAdmin" BOOLEAN NOT NULL DEFAULT false,
    "endedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnerOfferRule" (
    "kind" "OfferKind" NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "maxPercent" DOUBLE PRECISION NOT NULL,
    "maxAmount" DOUBLE PRECISION NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OwnerOfferRule_pkey" PRIMARY KEY ("kind")
);

-- CreateTable
CREATE TABLE "RefundStep" (
    "hoursBefore" DOUBLE PRECISION NOT NULL,
    "percent" DOUBLE PRECISION NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RefundStep_pkey" PRIMARY KEY ("hoursBefore")
);

-- CreateIndex
CREATE UNIQUE INDEX "Offer_code_key" ON "Offer"("code");

-- CreateIndex
CREATE INDEX "Offer_turfId_isActive_idx" ON "Offer"("turfId", "isActive");

-- CreateIndex
CREATE INDEX "Offer_fundedBy_createdAt_idx" ON "Offer"("fundedBy", "createdAt");

-- CreateIndex
CREATE INDEX "BookingGroup_offerId_bookingStatus_idx" ON "BookingGroup"("offerId", "bookingStatus");

-- AddForeignKey
ALTER TABLE "BookingGroup" ADD CONSTRAINT "BookingGroup_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_turfId_fkey" FOREIGN KEY ("turfId") REFERENCES "Turf"("id") ON DELETE CASCADE ON UPDATE CASCADE;

