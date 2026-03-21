-- CreateTable
CREATE TABLE "AppAnalyticsEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "productGid" TEXT,
    "kind" TEXT NOT NULL,
    "language" TEXT,
    "detail" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "AppAnalyticsEvent_shop_createdAt_idx" ON "AppAnalyticsEvent"("shop", "createdAt");

-- CreateIndex
CREATE INDEX "AppAnalyticsEvent_shop_productGid_idx" ON "AppAnalyticsEvent"("shop", "productGid");
