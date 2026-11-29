-- One entry pass per booking: all bookings in a multi-slot group share a code.

-- Codes may now repeat within a group, so replace the unique index with a plain one (admin search).
DROP INDEX IF EXISTS "Booking_bookingCode_key";
CREATE INDEX "Booking_bookingCode_idx" ON "Booking"("bookingCode");

-- Existing groups: give every booking the group's first-issued code.
UPDATE "Booking" AS b
SET "bookingCode" = first_code."bookingCode"
FROM (
  SELECT DISTINCT ON ("bookingGroupId") "bookingGroupId", "bookingCode"
  FROM "Booking"
  WHERE "bookingGroupId" IS NOT NULL AND "bookingCode" IS NOT NULL
  ORDER BY "bookingGroupId", "createdAt", "id"
) AS first_code
WHERE b."bookingGroupId" = first_code."bookingGroupId";
