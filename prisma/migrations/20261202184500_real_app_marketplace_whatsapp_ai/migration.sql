-- Enums for Real App Marketplace & WhatsApp
DO $$ BEGIN
  CREATE TYPE "MarketChannel" AS ENUM ('WEB', 'WHATSAPP');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "MarketListingStatus" AS ENUM (
    'PENDING_INSPECTOR_REVIEW',
    'INSPECTOR_REJECTED',
    'AWAITING_FARMER_CONFIRMATION',
    'LIVE_FOR_BIDS',
    'SOLD',
    'WITHDRAWN_SELL_ELSEWHERE',
    'EXPIRED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DeliveryMode" AS ENUM ('FARM_GATE_PICKUP', 'HUB_DELIVERY');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AlterTable: WhatsAppMessage (idempotent providerMessageId + metadata)
ALTER TABLE "WhatsAppMessage"
  ADD COLUMN IF NOT EXISTS "providerMessageId" VARCHAR(160),
  ADD COLUMN IF NOT EXISTS "messageType" VARCHAR(32) NOT NULL DEFAULT 'TEXT',
  ADD COLUMN IF NOT EXISTS "mediaMimeType" VARCHAR(128),
  ADD COLUMN IF NOT EXISTS "deliveryStatus" VARCHAR(32);

CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppMessage_providerMessageId_key"
  ON "WhatsAppMessage"("providerMessageId");

-- CreateTable: MarketListingDraft
CREATE TABLE IF NOT EXISTS "MarketListingDraft" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "farmerUserId" UUID,
  "phoneNumber" VARCHAR(32) NOT NULL,
  "farmerName" VARCHAR(160) NOT NULL DEFAULT 'Farmer',
  "location" VARCHAR(200) NOT NULL DEFAULT 'Karnataka',
  "preferredLocale" VARCHAR(10) NOT NULL DEFAULT 'en',
  "channel" "MarketChannel" NOT NULL DEFAULT 'WHATSAPP',
  "step" VARCHAR(40) NOT NULL DEFAULT 'ASK_CROP',
  "cropName" VARCHAR(160),
  "quantityKg" INTEGER,
  "reservePricePerKg" INTEGER,
  "biddingDurationHours" INTEGER,
  "mediaType" VARCHAR(32),
  "mediaUrl" TEXT,
  "mediaMimeType" VARCHAR(128),
  "pendingListingId" UUID,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketListingDraft_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MarketListingDraft_phoneNumber_key"
  ON "MarketListingDraft"("phoneNumber");
CREATE INDEX IF NOT EXISTS "MarketListingDraft_farmerUserId_idx"
  ON "MarketListingDraft"("farmerUserId");

-- CreateTable: MarketListing
CREATE TABLE IF NOT EXISTS "MarketListing" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "farmerUserId" UUID,
  "farmerPhone" VARCHAR(32) NOT NULL,
  "farmerName" VARCHAR(160) NOT NULL,
  "location" VARCHAR(200) NOT NULL,
  "sourceChannel" "MarketChannel" NOT NULL DEFAULT 'WEB',
  "cropName" VARCHAR(160) NOT NULL,
  "quantityKg" INTEGER NOT NULL,
  "reservePricePerKg" INTEGER NOT NULL,
  "biddingDurationHours" INTEGER NOT NULL DEFAULT 12,
  "biddingEndsAt" TIMESTAMPTZ(6),
  "mediaType" VARCHAR(32) NOT NULL DEFAULT 'PHOTO',
  "mediaUrl" TEXT NOT NULL,
  "mediaMimeType" VARCHAR(128) NOT NULL DEFAULT 'image/jpeg',
  "status" "MarketListingStatus" NOT NULL DEFAULT 'PENDING_INSPECTOR_REVIEW',
  "aiDetectedCrop" VARCHAR(160),
  "aiMatchesSelectedCrop" BOOLEAN,
  "aiGrade" VARCHAR(32),
  "aiConfidence" INTEGER,
  "aiIssuesJson" VARCHAR(2000),
  "aiExplanation" VARCHAR(2000),
  "aiModel" VARCHAR(80),
  "inspectorStatus" VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  "inspectorUserId" UUID,
  "inspectorName" VARCHAR(160),
  "inspectorNotes" VARCHAR(2000),
  "verifiedGrade" VARCHAR(32),
  "inspectedAt" TIMESTAMPTZ(6),
  "farmerConfirmedAt" TIMESTAMPTZ(6),
  "closedReason" VARCHAR(64),
  "acceptedBidId" UUID,
  "acceptedAliasCode" VARCHAR(64),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketListing_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "MarketListing_status_createdAt_idx"
  ON "MarketListing"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "MarketListing_farmerPhone_createdAt_idx"
  ON "MarketListing"("farmerPhone", "createdAt");
CREATE INDEX IF NOT EXISTS "MarketListing_farmerUserId_createdAt_idx"
  ON "MarketListing"("farmerUserId", "createdAt");

-- CreateTable: MarketBuyerAlias
CREATE TABLE IF NOT EXISTS "MarketBuyerAlias" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "listingId" UUID NOT NULL,
  "buyerUserId" UUID NOT NULL,
  "aliasCode" VARCHAR(64) NOT NULL,
  "buyerRating" VARCHAR(64) NOT NULL DEFAULT '4.8★ KYC-Verified',
  "distanceKm" INTEGER NOT NULL DEFAULT 65,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketBuyerAlias_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketBuyerAlias_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "MarketListing"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "MarketBuyerAlias_listingId_buyerUserId_key"
  ON "MarketBuyerAlias"("listingId", "buyerUserId");
CREATE UNIQUE INDEX IF NOT EXISTS "MarketBuyerAlias_listingId_aliasCode_key"
  ON "MarketBuyerAlias"("listingId", "aliasCode");

-- CreateTable: MarketBid
CREATE TABLE IF NOT EXISTS "MarketBid" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "listingId" UUID NOT NULL,
  "buyerUserId" UUID NOT NULL,
  "aliasCode" VARCHAR(64) NOT NULL,
  "buyerRating" VARCHAR(64) NOT NULL DEFAULT '4.8★ KYC-Verified',
  "distanceKm" INTEGER NOT NULL DEFAULT 65,
  "amountPerKg" INTEGER NOT NULL,
  "deliveryMode" "DeliveryMode" NOT NULL DEFAULT 'FARM_GATE_PICKUP',
  "transportCostPerKg" INTEGER NOT NULL DEFAULT 0,
  "grossAmount" INTEGER NOT NULL,
  "commissionAmount" INTEGER NOT NULL,
  "transportDeduction" INTEGER NOT NULL,
  "netFarmerPayout" INTEGER NOT NULL,
  "netEffectivePerKg" DOUBLE PRECISION NOT NULL,
  "status" VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketBid_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketBid_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "MarketListing"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "MarketBid_listingId_netFarmerPayout_idx"
  ON "MarketBid"("listingId", "netFarmerPayout");
CREATE INDEX IF NOT EXISTS "MarketBid_buyerUserId_createdAt_idx"
  ON "MarketBid"("buyerUserId", "createdAt");

-- CreateTable: MarketOrder
CREATE TABLE IF NOT EXISTS "MarketOrder" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "listingId" UUID NOT NULL,
  "bidId" UUID NOT NULL,
  "farmerPhone" VARCHAR(32) NOT NULL,
  "buyerUserId" UUID NOT NULL,
  "aliasCode" VARCHAR(64) NOT NULL,
  "cropName" VARCHAR(160) NOT NULL,
  "quantityKg" INTEGER NOT NULL,
  "pricePerKg" INTEGER NOT NULL,
  "deliveryMode" "DeliveryMode" NOT NULL,
  "grossAmount" INTEGER NOT NULL,
  "commissionAmount" INTEGER NOT NULL,
  "transportDeduction" INTEGER NOT NULL,
  "netFarmerPayout" INTEGER NOT NULL,
  "status" VARCHAR(48) NOT NULL DEFAULT 'CONFIRMED_PENDING_SETTLEMENT',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketOrder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketOrder_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "MarketListing"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "MarketOrder_listingId_key"
  ON "MarketOrder"("listingId");
CREATE UNIQUE INDEX IF NOT EXISTS "MarketOrder_bidId_key"
  ON "MarketOrder"("bidId");
CREATE INDEX IF NOT EXISTS "MarketOrder_buyerUserId_createdAt_idx"
  ON "MarketOrder"("buyerUserId", "createdAt");
CREATE INDEX IF NOT EXISTS "MarketOrder_farmerPhone_createdAt_idx"
  ON "MarketOrder"("farmerPhone", "createdAt");

-- CreateTable: AiCropAnalysis
CREATE TABLE IF NOT EXISTS "AiCropAnalysis" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "listingId" UUID,
  "analysisType" VARCHAR(48) NOT NULL,
  "model" VARCHAR(80) NOT NULL,
  "matchedCrop" BOOLEAN,
  "grade" VARCHAR(32),
  "confidence" INTEGER,
  "outputJson" TEXT NOT NULL,
  "latencyMs" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiCropAnalysis_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiCropAnalysis_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "MarketListing"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "AiCropAnalysis_listingId_createdAt_idx"
  ON "AiCropAnalysis"("listingId", "createdAt");
