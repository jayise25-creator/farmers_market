-- Database-level invariants that are not expressible in the Prisma schema.
ALTER TABLE "ProduceLot"
  ADD CONSTRAINT "produce_lot_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "Listing"
  ADD CONSTRAINT "listing_fixed_price_requires_amount"
  CHECK (NOT "fixedPriceEnabled" OR ("fixedPriceAmount" IS NOT NULL AND "fixedPriceAmount" >= 0));

ALTER TABLE "ListingReserveTerms"
  ADD CONSTRAINT "listing_reserve_access_version_positive" CHECK ("accessVersion" > 0);

ALTER TABLE "VerificationCase"
  ADD CONSTRAINT "verification_case_has_exactly_one_subject"
  CHECK (
    (("subjectUserId" IS NOT NULL)::int + ("farmId" IS NOT NULL)::int + ("produceLotId" IS NOT NULL)::int) = 1
  ),
  ADD CONSTRAINT "verification_case_subject_matches_type"
  CHECK (
    ("type" IN ('MOBILE', 'IDENTITY', 'BUYER_ELIGIBILITY') AND "subjectUserId" IS NOT NULL)
    OR ("type" = 'FARM' AND "farmId" IS NOT NULL)
    OR ("type" = 'PRODUCE' AND "produceLotId" IS NOT NULL)
  );

ALTER TABLE "MediaAsset"
  ADD CONSTRAINT "media_asset_has_owner_or_subject"
  CHECK (
    "ownerUserId" IS NOT NULL
    OR "farmId" IS NOT NULL
    OR "produceLotId" IS NOT NULL
    OR "verificationCaseId" IS NOT NULL
  );

ALTER TABLE "IdempotencyKey"
  ADD CONSTRAINT "idempotency_key_expiry_after_creation" CHECK ("expiresAt" > "createdAt");
