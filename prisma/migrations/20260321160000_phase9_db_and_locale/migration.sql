-- Redundant with existing queries; improves product + kind + language rollups.
CREATE INDEX "AppAnalyticsEvent_shop_productGid_createdAt_idx" ON "AppAnalyticsEvent"("shop", "productGid", "createdAt");
CREATE INDEX "AppAnalyticsEvent_shop_kind_createdAt_idx" ON "AppAnalyticsEvent"("shop", "kind", "createdAt");
CREATE INDEX "AppAnalyticsEvent_shop_language_createdAt_idx" ON "AppAnalyticsEvent"("shop", "language", "createdAt");

CREATE TABLE "ProductContentLocaleState" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "productGid" TEXT NOT NULL,
    "outputLanguage" TEXT NOT NULL,
    "structuredGeneratedAt" DATETIME,
    "structuredSavedAt" DATETIME,
    "seoGeneratedAt" DATETIME,
    "seoSavedAt" DATETIME,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "ProductContentLocaleState_shop_productGid_outputLanguage_key" ON "ProductContentLocaleState"("shop", "productGid", "outputLanguage");
CREATE INDEX "ProductContentLocaleState_shop_productGid_idx" ON "ProductContentLocaleState"("shop", "productGid");
