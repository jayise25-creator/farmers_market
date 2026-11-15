/*
  Warnings:

  - You are about to drop the column `isActive` on the `OrganisationMember` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "OrganisationMembershipStatus" AS ENUM ('INVITED', 'ACTIVE', 'DECLINED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "OtpPurpose" AS ENUM ('REGISTRATION', 'LOGIN');

-- CreateEnum
CREATE TYPE "OtpChallengeStatus" AS ENUM ('PENDING', 'VERIFIED', 'EXPIRED', 'LOCKED');

-- CreateEnum
CREATE TYPE "OtpDeliveryChannel" AS ENUM ('SMS', 'WHATSAPP', 'TEST');

-- CreateEnum
CREATE TYPE "AuthSessionRevocationReason" AS ENUM ('LOGOUT', 'USER_REVOCATION', 'REFRESH_REUSE', 'ACCOUNT_SUSPENDED', 'ADMINISTRATIVE', 'ORGANISATION_ACCESS_REVOKED');

-- CreateEnum
CREATE TYPE "OrganisationInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

-- AlterEnum
ALTER TYPE "OrganisationMemberRole" ADD VALUE 'ORGANISATION_ADMINISTRATOR';

-- DropIndex
DROP INDEX "OrganisationMember_userId_isActive_idx";

-- AlterTable
ALTER TABLE "OrganisationMember" ADD COLUMN     "acceptedAt" TIMESTAMPTZ(6),
ADD COLUMN     "invitedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "revokedAt" TIMESTAMPTZ(6),
ADD COLUMN     "revokedByUserId" UUID,
ADD COLUMN     "status" "OrganisationMembershipStatus" NOT NULL DEFAULT 'ACTIVE';

UPDATE "OrganisationMember" SET "status" = CASE WHEN "isActive" THEN 'ACTIVE'::"OrganisationMembershipStatus" ELSE 'REVOKED'::"OrganisationMembershipStatus" END;
ALTER TABLE "OrganisationMember" DROP COLUMN "isActive";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "reactivatedAt" TIMESTAMPTZ(6),
ADD COLUMN     "securityVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "suspendedAt" TIMESTAMPTZ(6),
ADD COLUMN     "suspensionReason" VARCHAR(1000);

-- CreateTable
CREATE TABLE "OtpChallenge" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID,
    "phoneNumberHash" CHAR(64) NOT NULL,
    "phoneLast4" CHAR(4) NOT NULL,
    "purpose" "OtpPurpose" NOT NULL,
    "deliveryChannel" "OtpDeliveryChannel" NOT NULL DEFAULT 'SMS',
    "otpHash" VARCHAR(255) NOT NULL,
    "status" "OtpChallengeStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "verifiedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OtpChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthRateLimit" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "scope" VARCHAR(64) NOT NULL,
    "subjectHash" CHAR(64) NOT NULL,
    "windowStart" TIMESTAMPTZ(6) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "blockedUntil" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AuthRateLimit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthSession" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "familyId" UUID NOT NULL DEFAULT gen_random_uuid(),
    "deviceName" VARCHAR(160),
    "userAgentHash" CHAR(64),
    "ipHash" CHAR(64),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "revocationReason" "AuthSessionRevocationReason",

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshTokenRecord" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sessionId" UUID NOT NULL,
    "tokenHash" VARCHAR(255) NOT NULL,
    "issuedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "consumedAt" TIMESTAMPTZ(6),
    "revokedAt" TIMESTAMPTZ(6),
    "replacementTokenId" UUID,

    CONSTRAINT "RefreshTokenRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrganisationInvitation" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organisationId" UUID NOT NULL,
    "createdByUserId" UUID NOT NULL,
    "acceptedByUserId" UUID,
    "recipientPhoneHash" CHAR(64) NOT NULL,
    "recipientPhoneLast4" CHAR(4) NOT NULL,
    "tokenHash" VARCHAR(255) NOT NULL,
    "status" "OrganisationInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(6),
    "revokedAt" TIMESTAMPTZ(6),
    "revokedByUserId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganisationInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OtpChallenge_phoneNumberHash_purpose_createdAt_idx" ON "OtpChallenge"("phoneNumberHash", "purpose", "createdAt");

-- CreateIndex
CREATE INDEX "OtpChallenge_expiresAt_idx" ON "OtpChallenge"("expiresAt");

-- CreateIndex
CREATE INDEX "AuthRateLimit_scope_subjectHash_blockedUntil_idx" ON "AuthRateLimit"("scope", "subjectHash", "blockedUntil");

-- CreateIndex
CREATE UNIQUE INDEX "AuthRateLimit_scope_subjectHash_windowStart_key" ON "AuthRateLimit"("scope", "subjectHash", "windowStart");

-- CreateIndex
CREATE INDEX "AuthSession_userId_revokedAt_expiresAt_idx" ON "AuthSession"("userId", "revokedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "AuthSession_familyId_idx" ON "AuthSession"("familyId");

-- CreateIndex
CREATE INDEX "RefreshTokenRecord_sessionId_expiresAt_idx" ON "RefreshTokenRecord"("sessionId", "expiresAt");

-- CreateIndex
CREATE INDEX "OrganisationInvitation_organisationId_status_expiresAt_idx" ON "OrganisationInvitation"("organisationId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "OrganisationInvitation_recipientPhoneHash_status_idx" ON "OrganisationInvitation"("recipientPhoneHash", "status");

-- CreateIndex
CREATE INDEX "OrganisationInvitation_expiresAt_idx" ON "OrganisationInvitation"("expiresAt");

-- CreateIndex
CREATE INDEX "OrganisationMember_userId_status_idx" ON "OrganisationMember"("userId", "status");

-- AddForeignKey
ALTER TABLE "OtpChallenge" ADD CONSTRAINT "OtpChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshTokenRecord" ADD CONSTRAINT "RefreshTokenRecord_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AuthSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganisationInvitation" ADD CONSTRAINT "OrganisationInvitation_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganisationInvitation" ADD CONSTRAINT "OrganisationInvitation_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganisationInvitation" ADD CONSTRAINT "OrganisationInvitation_acceptedByUserId_fkey" FOREIGN KEY ("acceptedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
