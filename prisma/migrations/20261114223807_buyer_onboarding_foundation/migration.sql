-- CreateEnum
CREATE TYPE "BuyerOnboardingStatus" AS ENUM ('NOT_STARTED', 'DRAFT', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "BuyerType" AS ENUM ('INDIVIDUAL', 'ORGANISATION');

-- AlterTable
ALTER TABLE "BuyerProfile" ADD COLUMN     "buyerType" "BuyerType",
ADD COLUMN     "contactEmail" VARCHAR(320),
ADD COLUMN     "contactName" VARCHAR(160),
ADD COLUMN     "onboardingStatus" "BuyerOnboardingStatus" NOT NULL DEFAULT 'NOT_STARTED',
ADD COLUMN     "operatingDistrict" VARCHAR(128),
ADD COLUMN     "operatingState" VARCHAR(128),
ADD COLUMN     "preferredLocale" VARCHAR(10) NOT NULL DEFAULT 'en';

-- AlterTable
ALTER TABLE "OrganisationMember" ALTER COLUMN "status" SET DEFAULT 'INVITED';

-- CreateTable
CREATE TABLE "OrganisationProfile" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organisationId" UUID NOT NULL,
    "tradeName" VARCHAR(255),
    "organisationType" VARCHAR(128),
    "contactEmail" VARCHAR(320),
    "contactPhone" VARCHAR(32),
    "businessAddress" VARCHAR(1000),
    "registeredAddress" VARCHAR(1000),
    "operatingState" VARCHAR(128),
    "operatingDistrict" VARCHAR(128),
    "onboardingStatus" "BuyerOnboardingStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "OrganisationProfile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrganisationProfile_organisationId_key" ON "OrganisationProfile"("organisationId");

-- AddForeignKey
ALTER TABLE "OrganisationProfile" ADD CONSTRAINT "OrganisationProfile_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
