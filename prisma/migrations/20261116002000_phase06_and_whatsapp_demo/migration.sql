-- CreateEnum
CREATE TYPE "WhatsAppConversationState" AS ENUM ('IDLE', 'ASK_CROP', 'ASK_QTY', 'ASK_PRICE', 'AWAITING_DECISION');

-- CreateEnum
CREATE TYPE "WhatsAppMessageDirection" AS ENUM ('INBOUND', 'OUTBOUND');

-- CreateEnum
CREATE TYPE "DemoProduceListingStatus" AS ENUM ('OPEN_FOR_BIDS', 'BID_RECEIVED', 'FARMER_ACCEPTED', 'FARMER_REJECTED');

-- AlterTable
ALTER TABLE "VerificationCase"
  ADD COLUMN "applicantName" VARCHAR(200),
  ADD COLUMN "location" VARCHAR(200),
  ADD COLUMN "gstNumber" VARCHAR(64),
  ADD COLUMN "mandiLicense" VARCHAR(128),
  ADD COLUMN "officerNotes" VARCHAR(2000);

-- CreateTable
CREATE TABLE "WhatsAppConversation" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "phoneNumber" VARCHAR(32) NOT NULL,
    "farmerName" VARCHAR(160) NOT NULL,
    "preferredLocale" VARCHAR(10) NOT NULL DEFAULT 'en',
    "state" "WhatsAppConversationState" NOT NULL DEFAULT 'IDLE',
    "draftCrop" VARCHAR(160),
    "draftQtyKg" INTEGER,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "WhatsAppConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppMessage" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversationId" UUID NOT NULL,
    "direction" "WhatsAppMessageDirection" NOT NULL,
    "text" VARCHAR(4000) NOT NULL,
    "buttonsJson" VARCHAR(2000),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemoProduceListing" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "farmerPhone" VARCHAR(32) NOT NULL,
    "farmerName" VARCHAR(160) NOT NULL,
    "cropName" VARCHAR(160) NOT NULL,
    "quantityKg" INTEGER NOT NULL,
    "reservePricePerKg" INTEGER NOT NULL,
    "location" VARCHAR(200) NOT NULL,
    "status" "DemoProduceListingStatus" NOT NULL DEFAULT 'OPEN_FOR_BIDS',
    "highestBidPerKg" INTEGER,
    "highestBidderName" VARCHAR(200),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "DemoProduceListing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppConversation_phoneNumber_key" ON "WhatsAppConversation"("phoneNumber");

-- CreateIndex
CREATE INDEX "WhatsAppMessage_conversationId_createdAt_idx" ON "WhatsAppMessage"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "DemoProduceListing_status_createdAt_idx" ON "DemoProduceListing"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "WhatsAppMessage" ADD CONSTRAINT "WhatsAppMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WhatsAppConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
