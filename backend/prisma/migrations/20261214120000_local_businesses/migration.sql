-- Local businesses: three tiers of listing (free, premium, offer), the
-- details a premium card and page show, and the payment link the owner can
-- send a business he has set up by email.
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
ALTER TABLE "BusinessListing" ADD COLUMN "photos" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "BusinessListing" ADD COLUMN "complimentary" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "BusinessListing" ADD COLUMN "payToken" TEXT;
ALTER TABLE "BusinessListing" ADD COLUMN "stripePriceId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "BusinessListing_payToken_key" ON "BusinessListing"("payToken");
