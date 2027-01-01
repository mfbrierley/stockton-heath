-- CreateTable
--
-- Additive and standalone. Apply it before deploying the code that writes to
-- it - see PROJECT_CONTEXT.md, migrations are applied by hand:
--
--   turso db shell stockton-heath < backend/prisma/migrations/20261220120000_ais_tracking/migration.sql
--
-- Deploying first does no harm: the AIS feed logs (once a minute) that it
-- could not record positions and carries on, and nothing else is affected.
--
-- Ship positions from our own AIS receiver along the Ship Canal through
-- Warrington, and each time a ship passes a swing bridge or Latchford Locks.
CREATE TABLE IF NOT EXISTS "AisPosition" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "mmsi" INTEGER NOT NULL,
    "shipName" TEXT,
    "lat" REAL NOT NULL,
    "lon" REAL NOT NULL,
    "speedKnots" REAL,
    "course" REAL,
    "receivedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "BridgePassage" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "mmsi" INTEGER NOT NULL,
    "shipName" TEXT,
    "crossing" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "passedAt" TEXT NOT NULL,
    "speedKnots" REAL
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AisPosition_receivedAt_idx" ON "AisPosition"("receivedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BridgePassage_passedAt_idx" ON "BridgePassage"("passedAt");
