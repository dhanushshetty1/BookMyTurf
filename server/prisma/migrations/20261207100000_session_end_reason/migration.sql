-- CreateEnum
CREATE TYPE "SessionEndReason" AS ENUM ('PASSWORD_CHANGED', 'PASSWORD_RESET_BY_ADMIN', 'SIGNED_OUT_BY_ADMIN');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "sessionEndReason" "SessionEndReason",
ADD COLUMN     "sessionEndedAt" TIMESTAMP(3);
