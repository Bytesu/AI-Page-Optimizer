-- CreateTable
CREATE TABLE "BulkOptimizationJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    "status" TEXT NOT NULL,
    "triggeredBy" TEXT NOT NULL,
    "productsTarget" INTEGER NOT NULL DEFAULT 0,
    "productsOk" INTEGER NOT NULL DEFAULT 0,
    "productsFailed" INTEGER NOT NULL DEFAULT 0,
    "message" TEXT,
    "detailsJson" TEXT
);
