-- AlterEnum
ALTER TYPE "VerificationStatus" ADD VALUE IF NOT EXISTS 'UNDER_REVIEW';
ALTER TYPE "VerificationStatus" ADD VALUE IF NOT EXISTS 'MORE_INFO_REQUESTED';

-- CreateEnum
CREATE TYPE "VerificationSubmissionStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'MORE_INFO_REQUESTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "VerificationDocumentType" AS ENUM ('IDENTITY_PAN', 'GST_CERTIFICATE', 'MANDI_APMC_LICENSE', 'FARM_LAND_RECORD', 'BUSINESS_REGISTRATION');

-- CreateEnum
CREATE TYPE "VerificationSubjectType" AS ENUM ('BUYER_INDIVIDUAL', 'BUYER_ORGANISATION', 'FARMER');

-- CreateEnum
CREATE TYPE "VerificationAuditAction" AS ENUM ('SUBMITTED', 'DOCUMENT_ADDED', 'APPROVED', 'REJECTED', 'MORE_INFO_REQUESTED');

-- AlterTable
ALTER TABLE "VerificationCase"
  ALTER COLUMN "type" SET DEFAULT 'BUYER_ELIGIBILITY',
  ALTER COLUMN "status" SET DEFAULT 'PENDING',
  ADD COLUMN "subjectType" "VerificationSubjectType",
  ADD COLUMN "submissionStatus" "VerificationSubmissionStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "buyerProfileId" UUID,
  ADD COLUMN "organisationProfileId" UUID,
  ADD COLUMN "submittedByUserId" UUID,
  ADD COLUMN "assignedOfficerId" UUID,
  ADD COLUMN "reviewNotes" VARCHAR(2000),
  ADD COLUMN "decisionReason" VARCHAR(1000),
  ADD COLUMN "submittedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "reviewedAt" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "VerificationDocument" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "verificationCaseId" UUID NOT NULL,
    "documentType" "VerificationDocumentType" NOT NULL,
    "documentNumber" VARCHAR(128) NOT NULL,
    "fileName" VARCHAR(255) NOT NULL,
    "fileUrl" VARCHAR(1024) NOT NULL,
    "status" "VerificationSubmissionStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationAuditEvent" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "verificationCaseId" UUID NOT NULL,
    "actorUserId" UUID,
    "action" "VerificationAuditAction" NOT NULL,
    "notes" VARCHAR(2000),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VerificationCase_subjectType_status_idx" ON "VerificationCase"("subjectType", "status");

-- CreateIndex
CREATE INDEX "VerificationCase_buyerProfileId_idx" ON "VerificationCase"("buyerProfileId");

-- CreateIndex
CREATE INDEX "VerificationCase_organisationProfileId_idx" ON "VerificationCase"("organisationProfileId");

-- CreateIndex
CREATE INDEX "VerificationDocument_verificationCaseId_createdAt_idx" ON "VerificationDocument"("verificationCaseId", "createdAt");

-- CreateIndex
CREATE INDEX "VerificationAuditEvent_verificationCaseId_createdAt_idx" ON "VerificationAuditEvent"("verificationCaseId", "createdAt");

-- AddForeignKey
ALTER TABLE "VerificationCase" ADD CONSTRAINT "VerificationCase_submittedByUserId_fkey" FOREIGN KEY ("submittedByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationCase" ADD CONSTRAINT "VerificationCase_assignedOfficerId_fkey" FOREIGN KEY ("assignedOfficerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationCase" ADD CONSTRAINT "VerificationCase_buyerProfileId_fkey" FOREIGN KEY ("buyerProfileId") REFERENCES "BuyerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationCase" ADD CONSTRAINT "VerificationCase_organisationProfileId_fkey" FOREIGN KEY ("organisationProfileId") REFERENCES "OrganisationProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationDocument" ADD CONSTRAINT "VerificationDocument_verificationCaseId_fkey" FOREIGN KEY ("verificationCaseId") REFERENCES "VerificationCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationAuditEvent" ADD CONSTRAINT "VerificationAuditEvent_verificationCaseId_fkey" FOREIGN KEY ("verificationCaseId") REFERENCES "VerificationCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationAuditEvent" ADD CONSTRAINT "VerificationAuditEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
