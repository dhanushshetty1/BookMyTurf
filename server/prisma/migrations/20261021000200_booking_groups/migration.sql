CREATE TABLE "BookingGroup" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "turfId" TEXT NOT NULL,
  "totalAmount" DOUBLE PRECISION NOT NULL,
  "bookingStatus" "BookingStatus" NOT NULL DEFAULT 'PENDING',
  "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BookingGroup_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Booking" ADD COLUMN "bookingGroupId" TEXT;
ALTER TABLE "Payment" ALTER COLUMN "bookingId" DROP NOT NULL;
ALTER TABLE "Payment" ADD COLUMN "bookingGroupId" TEXT;
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_exactly_one_booking_reference_check"
  CHECK (("bookingId" IS NOT NULL) <> ("bookingGroupId" IS NOT NULL));

CREATE INDEX "Booking_bookingGroupId_idx" ON "Booking"("bookingGroupId");
CREATE INDEX "BookingGroup_userId_createdAt_idx" ON "BookingGroup"("userId", "createdAt");
CREATE INDEX "BookingGroup_bookingStatus_expiresAt_idx" ON "BookingGroup"("bookingStatus", "expiresAt");
CREATE INDEX "BookingGroup_turfId_idx" ON "BookingGroup"("turfId");
CREATE UNIQUE INDEX "Payment_bookingGroupId_key" ON "Payment"("bookingGroupId");

ALTER TABLE "BookingGroup"
  ADD CONSTRAINT "BookingGroup_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookingGroup"
  ADD CONSTRAINT "BookingGroup_turfId_fkey"
  FOREIGN KEY ("turfId") REFERENCES "Turf"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_bookingGroupId_fkey"
  FOREIGN KEY ("bookingGroupId") REFERENCES "BookingGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_bookingGroupId_fkey"
  FOREIGN KEY ("bookingGroupId") REFERENCES "BookingGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
