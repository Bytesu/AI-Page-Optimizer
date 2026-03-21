export const FEEDBACK_CATEGORIES = [
  "general",
  "ai_quality",
  "bugs",
  "billing",
  "feature_request",
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  general: "General",
  ai_quality: "AI copy / scores / SEO quality",
  bugs: "Something broke",
  billing: "Plans & billing",
  feature_request: "Feature idea",
};

export function parseFeedbackCategory(raw: string): FeedbackCategory {
  const v = raw.trim() as FeedbackCategory;
  return FEEDBACK_CATEGORIES.includes(v) ? v : "general";
}
