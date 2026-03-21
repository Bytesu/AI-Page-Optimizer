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

/**
 * Determine if a shop should receive an upgrade recommendation
 * Based on feature usage and time spent in trial
 */
export async function shouldRecommendUpgrade(
  shop: string,
): Promise<{ shouldRecommend: boolean; reason?: string; targetTier?: SubscriptionTier }> {
  const tier = await getSubscriptionTierForShop(shop);

  // Don't recommend to already paid users
  if (tier !== "free") {
    return { shouldRecommend: false };
  }

  // Get usage statistics
  const events = await prisma.appAnalyticsEvent.findMany({
    where: { shop },
    select: { kind: true, createdAt: true },
  });

  if (events.length === 0) {
    return { shouldRecommend: false };
  }

  // Count feature usage
  const structuredCount = events.filter((e) => e.kind === "structured_generate_ok").length;
  const competitorCount = events.filter((e) => e.kind === "competitor_analysis_ok").length;
  const bulkCount = events.filter((e) => e.kind === "bulk_optimize_ok").length;

  // Check if user is approaching end of trial (more than 10 days used)
  const firstEvent = events[0]?.createdAt || new Date();
  const daysUsed = Math.floor((Date.now() - firstEvent.getTime()) / (1000 * 60 * 60 * 24));

  // Recommendation logic
  if (competitorCount > 3 || bulkCount > 5) {
    return {
      shouldRecommend: true,
      reason: "Heavy usage of Advanced features detected",
      targetTier: "advanced",
    };
  }

  if (structuredCount > 10 || daysUsed > 10) {
    return {
      shouldRecommend: true,
      reason: daysUsed > 10 ? "Trial period ending soon" : "Strong usage of Pro features",
      targetTier: "pro",
    };
  }

  return { shouldRecommend: false };
}
