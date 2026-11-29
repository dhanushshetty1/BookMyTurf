-- CreateEnum
CREATE TYPE "CourtSurface" AS ENUM ('HARD', 'CLAY', 'GRASS', 'SYNTHETIC', 'WOOD');

-- AlterTable
ALTER TABLE "Court" ADD COLUMN     "courtSetId" TEXT;

-- CreateTable
CREATE TABLE "CourtSet" (
    "id" TEXT NOT NULL,
    "turfId" TEXT NOT NULL,
    "type" "CourtType" NOT NULL,
    "name" TEXT NOT NULL,
    "surface" "CourtSurface",
    "isIndoor" BOOLEAN NOT NULL DEFAULT false,
    "pricePerHour" DOUBLE PRECISION NOT NULL,
    "weekendPricePerHour" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourtSet_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CourtSet_turfId_idx" ON "CourtSet"("turfId");

-- CreateIndex
CREATE INDEX "Court_courtSetId_idx" ON "Court"("courtSetId");

-- AddForeignKey
ALTER TABLE "Court" ADD CONSTRAINT "Court_courtSetId_fkey" FOREIGN KEY ("courtSetId") REFERENCES "CourtSet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourtSet" ADD CONSTRAINT "CourtSet_turfId_fkey" FOREIGN KEY ("turfId") REFERENCES "Turf"("id") ON DELETE CASCADE ON UPDATE CASCADE;
