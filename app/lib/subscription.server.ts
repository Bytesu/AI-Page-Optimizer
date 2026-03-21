import prisma from "../db.server";
import type { SubscriptionTier } from "./subscription-plan";

export async function getSubscriptionTierForShop(shop: string): Promise<SubscriptionTier> {
  if (process.env.SUBSCRIPTION_BYPASS === "1") {
    return "advanced";
  }
  const row = await prisma.shopBilling.findUnique({ where: { shop } });
  if (!row) return "free";
  if (row.status !== "active" && row.status !== "trialing") return "free";
  if (row.tier === "pro" || row.tier === "advanced") return row.tier;
  return "free";
}
