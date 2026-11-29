ALTER TABLE "Slot"
  ADD COLUMN "startTimeUTC" TIMESTAMP(3),
  ADD COLUMN "endTimeUTC" TIMESTAMP(3);

UPDATE "Slot"
SET
  "startTimeUTC" = ("date" + "startTime"::time) - INTERVAL '5 hours 30 minutes',
  "endTimeUTC" = (
    "date" + "endTime"::time
    + CASE
        WHEN "endTime"::time <= "startTime"::time THEN INTERVAL '1 day'
        ELSE INTERVAL '0 days'
      END
  ) - INTERVAL '5 hours 30 minutes';

ALTER TABLE "Slot"
  ALTER COLUMN "startTimeUTC" SET NOT NULL,
  ALTER COLUMN "endTimeUTC" SET NOT NULL;

DROP INDEX "Slot_courtId_date_startTime_key";
DROP INDEX "Slot_date_idx";

CREATE UNIQUE INDEX "Slot_courtId_startTimeUTC_key"
  ON "Slot"("courtId", "startTimeUTC");
CREATE INDEX "Slot_startTimeUTC_idx"
  ON "Slot"("startTimeUTC");

ALTER TABLE "Slot"
  DROP COLUMN "date",
  DROP COLUMN "startTime",
  DROP COLUMN "endTime";
