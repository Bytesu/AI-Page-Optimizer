-- CreateTable
CREATE TABLE "ShopIntegrationWebhook" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'Zapier',
    "url" TEXT NOT NULL,
    "secret" TEXT,
    "enabled" INTEGER NOT NULL DEFAULT 1,
    "notifyContentGenerated" INTEGER NOT NULL DEFAULT 1,
    "notifyContentUpdated" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "ShopIntegrationWebhook_shop_idx" ON "ShopIntegrationWebhook"("shop");
