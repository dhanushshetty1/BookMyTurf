-- Live cricket matches: the scorer uploads, players with the code watch.
CREATE TYPE "LiveMatchStatus" AS ENUM ('LIVE', 'DONE');

CREATE TABLE "LiveMatch" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "scorerId" TEXT NOT NULL,
    "bookingKey" TEXT NOT NULL,
    "state" JSONB NOT NULL,
    "summary" JSONB NOT NULL,
    "status" "LiveMatchStatus" NOT NULL DEFAULT 'LIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "rev" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LiveMatch_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LiveMatch_code_key" ON "LiveMatch"("code");
CREATE UNIQUE INDEX "LiveMatch_scorerId_clientId_key" ON "LiveMatch"("scorerId", "clientId");
CREATE INDEX "LiveMatch_scorerId_updatedAt_idx" ON "LiveMatch"("scorerId", "updatedAt");
CREATE INDEX "LiveMatch_bookingKey_idx" ON "LiveMatch"("bookingKey");
ALTER TABLE "LiveMatch" ADD CONSTRAINT "LiveMatch_scorerId_fkey" FOREIGN KEY ("scorerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
