-- Phase 05 corrective migration: buyer_onboarding_foundation_corrections
-- Additive changes only. No existing columns are dropped or altered.
-- No existing data is deleted or reset.
--
-- Context:
--   BuyerProfile.onboardingStatus and OrganisationProfile.onboardingStatus
--   progress through NOT_STARTED → DRAFT → SUBMITTED.
--
--   submittedAt semantics:
--     NOT_STARTED : submittedAt IS NULL
--     DRAFT       : submittedAt IS NULL
--     SUBMITTED   : submittedAt IS NOT NULL (populated by the service layer
--                   within a transaction on the SUBMITTED transition; must be
--                   explicitly updated on resubmission)
--
--   The CHECK constraints below enforce the database-level invariant that a
--   SUBMITTED row always carries a timestamp. They do NOT enforce one-way
--   state monotonicity (that responsibility belongs to the service layer).

-- AlterTable: add submittedAt to BuyerProfile
ALTER TABLE "BuyerProfile" ADD COLUMN "submittedAt" TIMESTAMPTZ(6);

-- AlterTable: add submittedAt to OrganisationProfile
ALTER TABLE "OrganisationProfile" ADD COLUMN "submittedAt" TIMESTAMPTZ(6);

-- CreateIndex: BuyerProfile admin query index (onboardingStatus + createdAt)
CREATE INDEX "BuyerProfile_onboardingStatus_createdAt_idx"
  ON "BuyerProfile"("onboardingStatus", "createdAt");

-- CreateIndex: OrganisationProfile admin query index (onboardingStatus + createdAt)
CREATE INDEX "OrganisationProfile_onboardingStatus_createdAt_idx"
  ON "OrganisationProfile"("onboardingStatus", "createdAt");

-- AddConstraint: SUBMITTED BuyerProfile rows must have a submittedAt timestamp.
-- This is a data-integrity backstop; transition enforcement is in the service layer.
ALTER TABLE "BuyerProfile"
  ADD CONSTRAINT "buyer_profile_submitted_has_timestamp"
  CHECK ("onboardingStatus" != 'SUBMITTED' OR "submittedAt" IS NOT NULL);

-- AddConstraint: SUBMITTED OrganisationProfile rows must have a submittedAt timestamp.
-- This is a data-integrity backstop; transition enforcement is in the service layer.
ALTER TABLE "OrganisationProfile"
  ADD CONSTRAINT "org_profile_submitted_has_timestamp"
  CHECK ("onboardingStatus" != 'SUBMITTED' OR "submittedAt" IS NOT NULL);
