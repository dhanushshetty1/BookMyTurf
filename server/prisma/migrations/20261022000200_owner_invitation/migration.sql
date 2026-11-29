CREATE TYPE "OwnerApplicationStatus" AS ENUM (
  'PENDING',
  'INVITING',
  'INVITED',
  'REJECTED',
  'COMPLETED'
);

CREATE TABLE "OwnerApplication" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "turfName" TEXT NOT NULL,
  "turfLocation" TEXT NOT NULL,
  "message" TEXT,
  "status" "OwnerApplicationStatus" NOT NULL DEFAULT 'PENDING',
  "reviewNote" TEXT,
  "inviteTokenHash" TEXT,
  "inviteExpiresAt" TIMESTAMP(3),
  "invitedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OwnerApplication_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OwnerApplication_email_key" ON "OwnerApplication"("email");
CREATE UNIQUE INDEX "OwnerApplication_inviteTokenHash_key" ON "OwnerApplication"("inviteTokenHash");
CREATE INDEX "OwnerApplication_status_createdAt_idx" ON "OwnerApplication"("status", "createdAt");
