-- Local businesses: listings without an offer, and the Featured spot.
--
-- Additive and every new column carries a default, so the currently deployed
-- code keeps working untouched once this is applied. Apply it BEFORE
-- deploying the code that reads it - migrations are applied by hand:
--
--   turso db shell stockton-heath < backend/prisma/migrations/20261214120000_local_businesses/migration.sql
--
-- plan defaults to 'offer' because every listing written before it existed
-- is a discount, and those businesses keep the £10 they agreed to.
--
-- Not re-runnable. SQLite has no ADD COLUMN IF NOT EXISTS, so applying this
-- twice fails with "duplicate column name" - harmless, like the other ALTER
-- TABLE migrations here.
ALTER TABLE "BusinessListing" ADD COLUMN "plan" TEXT NOT NULL DEFAULT 'offer';
ALTER TABLE "BusinessListing" ADD COLUMN "businessType" TEXT NOT NULL DEFAULT '';
ALTER TABLE "BusinessListing" ADD COLUMN "address" TEXT NOT NULL DEFAULT '';
ALTER TABLE "BusinessListing" ADD COLUMN "phone" TEXT NOT NULL DEFAULT '';
ALTER TABLE "BusinessListing" ADD COLUMN "website" TEXT NOT NULL DEFAULT '';
ALTER TABLE "BusinessListing" ADD COLUMN "tagline" TEXT NOT NULL DEFAULT '';
ALTER TABLE "BusinessListing" ADD COLUMN "featuredImageUrl" TEXT;
ALTER TABLE "BusinessListing" ADD COLUMN "stripePriceId" TEXT;

-- CreateTable
CREATE TABLE "FeaturedBooking" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "listingId" INTEGER NOT NULL,
    "startsOn" TEXT NOT NULL,
    "endsOn" TEXT NOT NULL,
    "months" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'held',
    "heldUntil" TEXT,
    "stripeSessionId" TEXT,
    "stripePaymentIntentId" TEXT,
    "amountPaid" INTEGER NOT NULL DEFAULT 0,
    "refundedAt" TEXT,
    "createdAt" TEXT NOT NULL,
    "updatedAt" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "FeaturedBooking_stripeSessionId_key" ON "FeaturedBooking"("stripeSessionId");

-- CreateIndex
CREATE INDEX "FeaturedBooking_listingId_idx" ON "FeaturedBooking"("listingId");
