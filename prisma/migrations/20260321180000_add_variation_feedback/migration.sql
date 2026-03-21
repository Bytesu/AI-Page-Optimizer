-- CreateTable "VariationFeedback"
CREATE TABLE "VariationFeedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "productGid" TEXT NOT NULL,
    "outputLanguage" TEXT NOT NULL DEFAULT 'en',
    "variationIndex" INTEGER,
    "rating" TEXT,
    "comment" TEXT,
    "savedAt" DATETIME,
    "respondedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "VariationFeedback_shop_createdAt_idx" ON "VariationFeedback"("shop", "createdAt");

-- CreateIndex
CREATE INDEX "VariationFeedback_shop_respondedAt_idx" ON "VariationFeedback"("shop", "respondedAt");

-- CreateIndex
CREATE INDEX "VariationFeedback_shop_rating_idx" ON "VariationFeedback"("shop", "rating");

-- CreateIndex
CREATE INDEX "VariationFeedback_shop_productGid_createdAt_idx" ON "VariationFeedback"("shop", "productGid", "createdAt");
