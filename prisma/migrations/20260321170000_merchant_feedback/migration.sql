-- CreateTable
CREATE TABLE "MerchantFeedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "contactEmail" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "MerchantFeedback_shop_createdAt_idx" ON "MerchantFeedback"("shop", "createdAt");
