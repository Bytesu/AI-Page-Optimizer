export type SubscriptionTier = "free" | "pro" | "advanced";

export type PlanFeatures = {
  /** Single structured copy path (English), no CRO scores / 3-up */
  basicStructuredOnly: boolean;
  conversionScoring3Variations: boolean;
  seoGeo: boolean;
  multiLanguage: boolean;
  competitors: boolean;
  bulkOptimize: boolean;
  automationCron: boolean;
};

export function planFeatures(tier: SubscriptionTier): PlanFeatures {
  switch (tier) {
    case "advanced":
      return {
        basicStructuredOnly: false,
        conversionScoring3Variations: true,
        seoGeo: true,
        multiLanguage: true,
        competitors: true,
        bulkOptimize: true,
        automationCron: true,
      };
    case "pro":
      return {
        basicStructuredOnly: false,
        conversionScoring3Variations: true,
        seoGeo: true,
        multiLanguage: true,
        competitors: false,
        bulkOptimize: false,
        automationCron: false,
      };
    default:
      return {
        basicStructuredOnly: true,
        conversionScoring3Variations: false,
        seoGeo: false,
        multiLanguage: false,
        competitors: false,
        bulkOptimize: false,
        automationCron: false,
      };
  }
}

export function tierLabel(tier: SubscriptionTier): string {
  switch (tier) {
    case "advanced":
      return "Advanced";
    case "pro":
      return "Pro";
    default:
      return "Free";
  }
}
