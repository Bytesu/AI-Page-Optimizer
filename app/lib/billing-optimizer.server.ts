/**
 * Billing & Upgrade Utilities
 *
 * Functions for upgrade prompts, ROI calculations, trial tracking, and plan recommendations.
 */

import prisma from "../db.server";
import type { SubscriptionTier } from "./subscription-plan";

/**
 * Billing period types for pricing calculation
 */
export type BillingPeriod = "monthly" | "annual";

/**
 * Trial progress information for a shop
 */
export type TrialProgress = {
  daysUsed: number;
  daysRemaining: number;
  progressPercent: number;
  featuresUsed: {
    structuredGeneration: boolean;
    conversionScoring: boolean;
    multiLanguage: boolean;
    competitors: boolean;
    bulkOptimize: boolean;
  };
  isTrialing: boolean;
};

/**
 * ROI calculation for upgrade recommendation
 */
export type ROICalculation = {
  currentTier: SubscriptionTier;
  targetTier: SubscriptionTier;
  monthlyPrice: number;
  savingsPerMonth: number;
  projectedImprovementPercent: number;
  breakEvenDays: number;
};

/**
 * Get trial progress for a shop
 * Trial is 14 days from first activation or account creation
 */
export async function getTrialProgress(shop: string): Promise<TrialProgress> {
  const billing = await prisma.shopBilling.findUnique({
    where: { shop },
  });

  // Default trial is 14 days from creation
  const trialDays = 14;
  const createdAt = billing?.updatedAt || new Date();
  const now = new Date();
  const daysUsed = Math.floor((now.getTime() - createdAt.getTime()) / (1000 * 60 * 60 * 24));
  const daysRemaining = Math.max(0, trialDays - daysUsed);
  const progressPercent = Math.round(((daysUsed / trialDays) * 100) as number);

  // Check which features have been used
  const analyticsEvents = await prisma.appAnalyticsEvent.findMany({
    where: { shop },
    select: { kind: true, detail: true },
  });

  const kinds = new Set(analyticsEvents.map((e) => e.kind));

  return {
    daysUsed,
    daysRemaining,
    progressPercent,
    featuresUsed: {
      structuredGeneration: kinds.has("structured_generate_ok"),
      conversionScoring: kinds.has("structured_generate_ok"), // Same feature
      multiLanguage: analyticsEvents.some(
        (e) => e.kind === "structured_generate_ok" && e.detail?.includes("lang"),
      ),
      competitors: kinds.has("competitor_analysis_ok"),
      bulkOptimize: kinds.has("bulk_optimize_ok"),
    },
    isTrialing: billing?.status === "trialing" || daysRemaining > 0,
  };
}

/**
 * Recommend tier for a shop based on analytics
 */
export async function getRecommendedTierForShop(
  shop: string,
): Promise<SubscriptionTier> {
  const events = await prisma.appAnalyticsEvent.findMany({
    where: { shop },
    select: { kind: true, detail: true },
  });

  const kinds = new Map<string, number>();
  for (const e of events) {
    kinds.set(e.kind, (kinds.get(e.kind) ?? 0) + 1);
  }

  const structuredCount = kinds.get("structured_generate_ok") ?? 0;
  const competitorCount = kinds.get("competitor_analysis_ok") ?? 0;
  const bulkCount = kinds.get("bulk_optimize_ok") ?? 0;

  // Advanced: heavy usage of competitors or bulk optimize
  if (competitorCount > 5 || bulkCount > 10) {
    return "advanced";
  }

  // Pro: moderate usage of generation (5+ times) or showing interest in scaling
  if (structuredCount > 5) {
    return "pro";
  }

  // Free: light usage
  return "free";
}

/**
 * Base prices per tier per month (in cents)
 */
const BASE_PRICES: Record<SubscriptionTier, number> = {
  free: 0,
  pro: 2900, // $29
  advanced: 7900, // $79
};

/**
 * Annual discount (e.g., 10% off)
 */
const ANNUAL_DISCOUNT_PERCENT = 10;

/**
 * Get discounted price for a tier and billing period
 */
export function getDiscountedPrice(
  tier: SubscriptionTier,
  period: BillingPeriod,
): number {
  const basePrice = BASE_PRICES[tier];
  if (basePrice === 0) return 0;

  if (period === "annual") {
    const annualPrice = basePrice * 12;
    const discounted = annualPrice * (1 - ANNUAL_DISCOUNT_PERCENT / 100);
    return Math.round(discounted);
  }

  return basePrice;
}

/**
 * Calculate ROI for upgrading from one tier to another
 *
 * Assumptions:
 * - Each AI generation can improve conversion by ~2-3%
 * - Each saved generation is worth potential ROI based on shop size
 */
export function calculateROI(
  currentTier: SubscriptionTier,
  targetTier: SubscriptionTier,
  analyticsProductCount: number,
): ROICalculation {
  const currentPrice = getDiscountedPrice(currentTier, "monthly");
  const targetPrice = getDiscountedPrice(targetTier, "monthly");
  const monthlyPrice = targetPrice - currentPrice;

  // Conservative estimates: 2% improvement per optimized product
  // With 100 products: 2-4% overall conversion lift
  // At typical AOV (~$50-100) and 1% base conversion = ~$50-100 per month per 1% lift
  const baseValuePerSession = 75; // dollars, conservative estimate
  const expectedLift = analyticsProductCount * 0.02;
  const savingsPerMonth = expectedLift * baseValuePerSession;

  const projectedImprovementPercent = Math.min(5, expectedLift * 100);
  const breakEvenDays = monthlyPrice > 0 ? Math.ceil((monthlyPrice * 100) / savingsPerMonth) : 0;

  return {
    currentTier,
    targetTier,
    monthlyPrice,
    savingsPerMonth: Math.round(savingsPerMonth),
    projectedImprovementPercent: Math.round(projectedImprovementPercent * 100) / 100,
    breakEvenDays: Math.max(1, breakEvenDays),
  };
}

/**
 * Features available per tier
 */
export const TIER_FEATURES: Record<
  SubscriptionTier,
  { label: string; features: Array<{ name: string; included: boolean }> }
> = {
  free: {
    label: "Free Plan",
    features: [
      { name: "Structured product content", included: true },
      { name: "CRO (3 variation scoring)", included: false },
      { name: "Multi-language support", included: false },
      { name: "SEO / Geo optimization", included: false },
      { name: "Competitor analysis", included: false },
      { name: "Bulk optimization", included: false },
      { name: "Automation & cron jobs", included: false },
    ],
  },
  pro: {
    label: "Pro Plan ($29/month)",
    features: [
      { name: "Structured product content", included: true },
      { name: "CRO (3 variation scoring)", included: true },
      { name: "Multi-language support", included: true },
      { name: "SEO / Geo optimization", included: true },
      { name: "Competitor analysis", included: false },
      { name: "Bulk optimization", included: false },
      { name: "Automation & cron jobs", included: false },
    ],
  },
  advanced: {
    label: "Advanced Plan ($79/month)",
    features: [
      { name: "Structured product content", included: true },
      { name: "CRO (3 variation scoring)", included: true },
      { name: "Multi-language support", included: true },
      { name: "SEO / Geo optimization", included: true },
      { name: "Competitor analysis", included: true },
      { name: "Bulk optimization", included: true },
      { name: "Automation & cron jobs", included: true },
    ],
  },
};
