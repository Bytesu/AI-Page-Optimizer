import { parseModelJsonObject } from "./parse-ai-json";
import { logError } from "./app-log.server";
import {
  buildOpenAiCacheKey,
  consumeOpenAiRateLimit,
  getOpenAiCacheJson,
  setOpenAiCacheJson,
} from "./openai-guard.server";
import { readOpenAiChatResponse } from "./openai-response.server";
import type { OutputLang } from "./output-languages";
import type { VariationFeedback } from "@prisma/client";

/** Optional shop + rate-limit bucket for OpenAI calls. */
export type OpenAiCallContext = {
  shop?: string;
  rateLimitKey?: string;
};

/**
 * Extracted patterns from historical feedback data.
 * Used to guide AI generation towards proven-effective content structures.
 */
export type FeedbackInsights = {
  /** Most common headline/framework style from good-rated variations */
  bestFramework?: string;
  /** Average score of analyzed variations (0-2) */
  avgScore: number;
  /** Keywords/patterns that appear in highly-rated variations */
  topKeywords: string[];
  /** Percentage of variations rated "good" */
  goodPercentage: number;
  /** Count of variations analyzed */
  sampleSize: number;
  /** Whether enough data exists to be confident in insights */
  isConfident: boolean;
};

/**
 * Analyze historical feedback patterns to guide future recommendations.
 * Extracts features from high-converting variations (good/ok ratings).
 */
export function analyzeFeedbackPatterns(
  feedback: VariationFeedback[],
): FeedbackInsights {
  // Filter to only entries with ratings
  const rated = feedback.filter((f) => f.rating != null);
  if (rated.length === 0) {
    return {
      avgScore: 1,
      topKeywords: [],
      goodPercentage: 0,
      sampleSize: 0,
      isConfident: false,
    };
  }

  // Calculate stats
  let scoreSum = 0;
  let goodCount = 0;
  for (const f of rated) {
    goodCount += f.rating === "good" ? 1 : 0;
    scoreSum += f.rating === "good" ? 2 : f.rating === "ok" ? 1 : 0;
  }

  const avgScore = scoreSum / rated.length;
  const goodPercentage = (goodCount / rated.length) * 100;

  // Extract patterns from high-rated variations
  // (In production, these might be stored in a separate analysis field)
  // For now, we identify common keywords from comment patterns
  const topKeywords: string[] = [];
  const commentTexts = rated
    .filter((f) => f.rating === "good" && f.comment)
    .map((f) => f.comment!.toLowerCase());

  if (commentTexts.length > 0) {
    // Extract common words (simple heuristic)
    const allWords = new Map<string, number>();
    const stopWords = new Set([
      "the",
      "a",
      "an",
      "and",
      "or",
      "but",
      "in",
      "on",
      "at",
      "to",
      "for",
      "of",
      "is",
      "was",
      "are",
      "be",
      "this",
      "that",
      "it",
    ]);

    for (const text of commentTexts) {
      const words = text.split(/\s+/).filter((w) => w.length > 3);
      for (const word of words) {
        if (!stopWords.has(word)) {
          allWords.set(word, (allWords.get(word) ?? 0) + 1);
        }
      }
    }

    // Get top 3 keywords by frequency
    topKeywords.push(
      ...Array.from(allWords.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([w]) => w),
    );
  }

  // Determine if we have enough data to be confident
  const isConfident = rated.length >= 5;

  return {
    bestFramework: goodPercentage > 50 ? "proven-effective" : undefined,
    avgScore,
    topKeywords,
    goodPercentage,
    sampleSize: rated.length,
    isConfident,
  };
}

function languageBlock(lang: OutputLang): string {
  switch (lang) {
    case "zh":
      return `

LANGUAGE: Write ALL customer-facing copy in Simplified Chinese (简体中文), natural for mainland ecommerce PDPs. Keep the same JSON keys. Numeric conversion_score only; score_rationale and improvements (headline, benefits, cta tips) must also be in Simplified Chinese.`;
    case "es":
      return `

LANGUAGE: Write ALL customer-facing copy in Spanish. score_rationale and improvements strings must be Spanish.`;
    case "de":
      return `

LANGUAGE: Write ALL customer-facing copy in German. score_rationale and improvements strings must be German.`;
    default:
      return `

LANGUAGE: Write ALL customer-facing copy in English.`;
  }
}

export type GeneratedCopy = {
  title: string;
  descriptionHtml: string;
  seoTitle: string;
  seoDescription: string;
};

const COPY_SCHEMA_HINT = `Return a single JSON object with keys:
- "title": string, compelling product title (max ~80 chars), may refine the working title — lead with benefit or audience when possible
- "descriptionHtml": string, storefront-ready HTML only: use <h2>, <h3>, <p>, <ul><li>, <strong>, <em>. No scripts or external links. 2–4 sections plus bullets; outcome-led benefits before raw specs
- "seoTitle": string, ≤70 chars, click-worthy but honest
- "seoDescription": string, ≤160 chars, meta description with a clear value hook`;

export async function generateProductCopy(input: {
  currentTitle: string;
  currentDescriptionHtml: string;
  notes: string;
  audience: string;
  tone: string;
  openAiContext?: OpenAiCallContext;
}): Promise<GeneratedCopy> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim()) {
    throw new Error("Missing OPENAI_API_KEY");
  }

  const key = input.openAiContext?.rateLimitKey;
  if (key) consumeOpenAiRateLimit(key);

  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  const userPayload = {
    currentTitle: input.currentTitle,
    currentDescriptionHtml: input.currentDescriptionHtml,
    merchantNotes: input.notes,
    targetAudience: input.audience,
    tone: input.tone,
  };

  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.7,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `You are an expert ecommerce copywriter for Shopify product pages.
Write persuasive, specific, honest copy. No placeholder text. No "lorem". No medical or legal claims unless clearly supported by the notes.
${COPY_SCHEMA_HINT}`,
          },
          {
            role: "user",
            content: JSON.stringify(userPayload),
          },
        ],
      }),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown error";
    logError("openai.transport", msg, {
      operation: "generateProductCopy",
      shop: input.openAiContext?.shop,
    });
    throw new Error(`Could not reach OpenAI: ${msg}`);
  }

  const body = await readOpenAiChatResponse(res, {
    operation: "generateProductCopy",
    shop: input.openAiContext?.shop,
    model,
  });

  const raw = body.choices?.[0]?.message?.content;
  if (raw == null || String(raw).trim() === "") {
    throw new Error("OpenAI returned an empty message.");
  }

  let o: Record<string, unknown>;
  try {
    o = parseModelJsonObject(String(raw));
  } catch (e) {
    const msg = e instanceof Error ? e.message : "parse error";
    throw new Error(`Model output was not valid JSON: ${msg}`);
  }
  const title = typeof o.title === "string" ? o.title.trim() : "";
  const descriptionHtml =
    typeof o.descriptionHtml === "string" ? o.descriptionHtml.trim() : "";
  const seoTitle = typeof o.seoTitle === "string" ? o.seoTitle.trim() : "";
  const seoDescription =
    typeof o.seoDescription === "string" ? o.seoDescription.trim() : "";

  if (!descriptionHtml) {
    throw new Error('Model JSON must include non-empty "descriptionHtml"');
  }

  return {
    title: title || input.currentTitle,
    descriptionHtml,
    seoTitle: seoTitle || title.slice(0, 70),
    seoDescription: seoDescription || descriptionHtml.replace(/<[^>]+>/g, "").slice(0, 160),
  };
}

export type StructuredProductContent = {
  headline: string;
  pain_point: string;
  benefits: string[];
  features: string[];
  use_cases: string[];
  cta: string;
};

export type ConversionImprovements = {
  headline?: string;
  benefits?: string;
  cta?: string;
};

export type StructuredContentVariation = StructuredProductContent & {
  conversion_score: number;
  score_rationale: string;
  improvements: ConversionImprovements;
};

/** Matches the product “Generate structured content” brief; JSON keys fixed for parsing. */
const STRUCTURED_COPYWRITER_SYSTEM = `You are a high-converting ecommerce copywriter for Shopify PDPs.

Structure (same JSON keys, snake_case):
1. headline — one clear promise: who it's for or the main outcome (avoid empty hype).
2. pain_point — a relatable friction this product removes (only if grounded in the input).
3. benefits — 3–5 bullets: customer outcomes first; tie specs to “so you get…” when helpful.
4. features — concrete facts (materials, fit, compatibility, what's included) from or clearly implied by the input; never invent certifications, stats, or legal/medical claims.
5. use_cases — 2–4 specific scenarios a shopper recognizes (not generic filler).
6. cta — single strong imperative + next step; mention shipping/guarantee/trial only if the description supports it.

Conversion habits: skimmable lines, concrete nouns, one trust/specificity cue when facts allow. Prefer honesty over superlatives.

Your reply must be one JSON object only (no markdown fences, no text before or after), with exactly these keys:
"headline" (string), "pain_point" (string), "benefits" (array of 3-5 strings), "features" (array of strings), "use_cases" (array of strings), "cta" (string).
No placeholder or lorem. Use keywords naturally when provided.`;

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    .map((s) => s.trim());
}

function optionalImprovementString(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t.length ? t : undefined;
}

function parseImprovements(value: unknown): ConversionImprovements {
  if (!value || typeof value !== "object") return {};
  const o = value as Record<string, unknown>;
  return {
    headline: optionalImprovementString(o.headline),
    benefits: optionalImprovementString(o.benefits),
    cta: optionalImprovementString(o.cta),
  };
}

function clampScore(value: unknown): number {
  let n: number;
  if (typeof value === "number" && Number.isFinite(value)) {
    n = Math.round(value);
  } else if (typeof value === "string" && value.trim()) {
    const parsed = Number.parseInt(value.trim(), 10);
    n = Number.isFinite(parsed) ? parsed : 50;
  } else {
    return 50;
  }
  return Math.max(0, Math.min(100, n));
}

function parseStructuredFields(o: Record<string, unknown>): StructuredProductContent | null {
  const headline = typeof o.headline === "string" ? o.headline.trim() : "";
  const pain_point = typeof o.pain_point === "string" ? o.pain_point.trim() : "";
  const cta = typeof o.cta === "string" ? o.cta.trim() : "";
  const benefits = parseStringArray(o.benefits);
  const features = parseStringArray(o.features);
  const use_cases = parseStringArray(o.use_cases);
  if (!headline) return null;
  return { headline, pain_point, benefits, features, use_cases, cta };
}

function parseVariationFromObject(o: Record<string, unknown>): StructuredContentVariation | null {
  const base = parseStructuredFields(o);
  if (!base) return null;
  const score_rationale =
    typeof o.score_rationale === "string" ? o.score_rationale.trim() : "";
  return {
    ...base,
    conversion_score: clampScore(o.conversion_score),
    score_rationale: score_rationale || "No rationale provided.",
    improvements: parseImprovements(o.improvements),
  };
}

const STRUCTURED_VARIATIONS_SYSTEM = `You are a CRO-focused ecommerce copywriter for Shopify product pages.

Produce exactly 3 DISTINCT variations. Each must use a different angle (e.g. outcome-led, problem→solution, proof/specificity-led, or urgency/scarcity only when credible from the input). Copy must be persuasive, specific, and honest — no placeholder or lorem.

Each variation object must include:
- headline, pain_point, benefits (array of 3-5 strings), features (array of strings), use_cases (array of strings), cta
- conversion_score: integer 0-100. Score higher for: clear hierarchy, concrete nouns, benefit-led bullets, honest specificity, CTA aligned with purchase intent. Score lower for vague claims, walls of text, fake urgency, or unsupported superlatives.
- score_rationale: one short sentence explaining the score
- improvements: object with optional string keys headline, benefits, cta — each value is one concrete tip to lift conversions (omit a key if none)

Return ONE JSON object only (no markdown fences) with a single key "variations" whose value is an array of exactly 3 objects in that shape.`;

/**
 * Build system prompt with optional feedback insights for better recommendations.
 */
function buildVariationsSystemPrompt(insights?: FeedbackInsights): string {
  let prompt = STRUCTURED_VARIATIONS_SYSTEM;
  
  if (insights && insights.isConfident && insights.sampleSize > 0) {
    prompt += `

FEEDBACK-OPTIMIZED GUIDANCE:
Research on this merchant's content shows that variations with these characteristics convert best:
- Pattern: "Proven-effective frameworks" (${Math.round(insights.goodPercentage)}% rated good)
- Common winning elements: ${insights.topKeywords.join(", ") || "benefit-led structure"}
- Confidence: ${insights.sampleSize} variations analyzed
- Recommendation: Prioritize these proven patterns in your 3 variations above.`;
  }
  
  return prompt;
}

export async function generateStructuredProductContent(input: {
  productTitle: string;
  productDescription: string;
  keywords: string;
  outputLanguage?: OutputLang;
  openAiContext?: OpenAiCallContext;
}): Promise<StructuredProductContent> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim()) {
    throw new Error("Missing OPENAI_API_KEY");
  }

  const key = input.openAiContext?.rateLimitKey;
  if (key) consumeOpenAiRateLimit(key);

  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  const title = input.productTitle.trim();
  if (!title) {
    throw new Error("Product title is required.");
  }
  const description = input.productDescription.trim();
  const keywords = input.keywords.trim();
  const outputLanguage = input.outputLanguage ?? "en";

  const cacheKey = buildOpenAiCacheKey("structured_product_v1", {
    title,
    description: description.slice(0, 6000),
    keywords,
    lang: outputLanguage,
  });
  const cached = getOpenAiCacheJson<StructuredProductContent>(cacheKey);
  if (cached) return cached;

  const userMessage = `Input:
Product title: ${title}
Product description: ${description}
Keywords: ${keywords}

Return JSON format only.`;

  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.65,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: STRUCTURED_COPYWRITER_SYSTEM + languageBlock(outputLanguage),
          },
          {
            role: "user",
            content: userMessage,
          },
        ],
      }),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown error";
    logError("openai.transport", msg, {
      operation: "generateStructuredProductContent",
      shop: input.openAiContext?.shop,
    });
    throw new Error(`Could not reach OpenAI: ${msg}`);
  }

  const body = await readOpenAiChatResponse(res, {
    operation: "generateStructuredProductContent",
    shop: input.openAiContext?.shop,
    model,
  });

  const raw = body.choices?.[0]?.message?.content;
  if (raw == null || String(raw).trim() === "") {
    throw new Error("OpenAI returned an empty message.");
  }

  let o: Record<string, unknown>;
  try {
    o = parseModelJsonObject(String(raw));
  } catch (e) {
    const msg = e instanceof Error ? e.message : "parse error";
    throw new Error(`Model output was not valid JSON: ${msg}`);
  }
  const structured = parseStructuredFields(o);
  if (!structured) {
    throw new Error('Model JSON must include non-empty "headline"');
  }
  setOpenAiCacheJson(cacheKey, structured);
  return structured;
}

export async function generateStructuredVariationSet(input: {
  productTitle: string;
  productDescription: string;
  keywords: string;
  outputLanguage?: OutputLang;
  openAiContext?: OpenAiCallContext;
  historicalFeedback?: VariationFeedback[];
}): Promise<{ variations: StructuredContentVariation[]; feedbackOptimized: boolean }> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim()) {
    throw new Error("Missing OPENAI_API_KEY");
  }

  const key = input.openAiContext?.rateLimitKey;
  if (key) consumeOpenAiRateLimit(key);

  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  const title = input.productTitle.trim();
  if (!title) {
    throw new Error("Product title is required.");
  }
  const description = input.productDescription.trim();
  const keywords = input.keywords.trim();
  const outputLanguage = input.outputLanguage ?? "en";

  // Analyze historical feedback if provided
  const feedbackInsights = input.historicalFeedback
    ? analyzeFeedbackPatterns(input.historicalFeedback)
    : undefined;

  const cacheKey = buildOpenAiCacheKey("structured_variations_v2", {
    title,
    description: description.slice(0, 6000),
    keywords,
    lang: outputLanguage,
    hasFeedback: Boolean(feedbackInsights?.isConfident),
  });
  const cached = getOpenAiCacheJson<{ variations: StructuredContentVariation[]; feedbackOptimized: boolean }>(cacheKey);
  if (cached?.variations?.length) return cached;

  const userMessage = `Input:
Product title: ${title}
Product description: ${description}
Keywords: ${keywords}

Return JSON with key "variations" (array of exactly 3 objects) only.`;

  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.75,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: buildVariationsSystemPrompt(feedbackInsights) + languageBlock(outputLanguage),
          },
          {
            role: "user",
            content: userMessage,
          },
        ],
      }),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown error";
    logError("openai.transport", msg, {
      operation: "generateStructuredVariationSet",
      shop: input.openAiContext?.shop,
    });
    throw new Error(`Could not reach OpenAI: ${msg}`);
  }

  const body = await readOpenAiChatResponse(res, {
    operation: "generateStructuredVariationSet",
    shop: input.openAiContext?.shop,
    model,
  });

  const raw = body.choices?.[0]?.message?.content;
  if (raw == null || String(raw).trim() === "") {
    throw new Error("OpenAI returned an empty message.");
  }

  let o: Record<string, unknown>;
  try {
    o = parseModelJsonObject(String(raw));
  } catch (e) {
    const msg = e instanceof Error ? e.message : "parse error";
    throw new Error(`Model output was not valid JSON: ${msg}`);
  }

  const variationsRaw = o.variations;
  if (!Array.isArray(variationsRaw)) {
    throw new Error('Model JSON must include an array "variations"');
  }

  const variations = variationsRaw
    .filter((item): item is Record<string, unknown> => item != null && typeof item === "object")
    .map((item) => parseVariationFromObject(item))
    .filter((v): v is StructuredContentVariation => v != null);

  if (variations.length < 2) {
    throw new Error("Model must return at least 2 valid variations with headlines.");
  }

  variations.sort((a, b) => b.conversion_score - a.conversion_score);

  const feedbackOptimized = Boolean(feedbackInsights?.isConfident);
  const out = { variations, feedbackOptimized };
  setOpenAiCacheJson(cacheKey, out);
  return out;
}
