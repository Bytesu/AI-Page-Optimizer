import { parseModelJsonObject } from "./parse-ai-json";
import type { OpenAiCallContext } from "./ai-copy.server";
import { logError } from "./app-log.server";
import { consumeOpenAiRateLimit } from "./openai-guard.server";
import { readOpenAiChatResponse } from "./openai-response.server";
import type { CompetitorPlatform, ScrapedCompetitorPage } from "./competitor-scrape.server";

export type CompetitorHighlight = {
  source_index: number;
  source_url: string;
  platform: CompetitorPlatform;
  inferred_title: string;
  selling_points: string[];
  features: string[];
  tone_notes?: string;
};

export type CompetitorRecommendation = {
  area: "headline" | "benefits" | "cta" | "trust" | "seo" | "features" | "other";
  suggestion: string;
};

export type CompetitorAnalysisResult = {
  competitor_highlights: CompetitorHighlight[];
  your_product_strengths: string[];
  gaps_vs_competitors: string[];
  recommendations: CompetitorRecommendation[];
  comparison_summary: string;
};

const SYSTEM = `You are a senior ecommerce copy strategist. You compare a merchant's product with competitor listing pages (scraped text excerpts — they may be incomplete or noisy).

Return ONE JSON object only (no markdown), with exactly these keys:
- "competitor_highlights": array of objects, one per competitor input in order (same length as inputs). Each object:
  - "source_index": number (0-based index matching input order)
  - "source_url": string (echo the URL provided)
  - "platform": one of "shopify" | "amazon" | "aliexpress" | "unknown" (echo or refine from input label)
  - "inferred_title": string (best guess product name from text)
  - "selling_points": array of 3-7 short strings (value props / hooks the competitor emphasizes)
  - "features": array of strings (specs, materials, what's included, logistics claims if visible)
  - "tone_notes": optional string (how they position the product)
- "your_product_strengths": array of strings (what the merchant already does well vs competitors)
- "gaps_vs_competitors": array of strings (themes or proof the merchant is missing vs top competitor angles)
- "recommendations": array of objects with "area" (one of headline, benefits, cta, trust, seo, features, other) and "suggestion" (concrete copy or structural advice for their PDP)
- "comparison_summary": string (2-4 sentences for a merchant dashboard)

If scraped text for a competitor is thin, still infer cautiously and note uncertainty in tone_notes. Never invent medical or legal claims.`;

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    .map((s) => s.trim());
}

function parseArea(
  v: unknown,
): "headline" | "benefits" | "cta" | "trust" | "seo" | "features" | "other" {
  const s = typeof v === "string" ? v.toLowerCase().trim() : "";
  if (
    s === "headline" ||
    s === "benefits" ||
    s === "cta" ||
    s === "trust" ||
    s === "seo" ||
    s === "features" ||
    s === "other"
  ) {
    return s;
  }
  return "other";
}

function parseHighlight(o: Record<string, unknown>, fallbackIndex: number): CompetitorHighlight | null {
  const source_index =
    typeof o.source_index === "number" && Number.isFinite(o.source_index)
      ? Math.max(0, Math.floor(o.source_index))
      : fallbackIndex;
  const source_url = typeof o.source_url === "string" ? o.source_url.trim() : "";
  const platform = (typeof o.platform === "string" ? o.platform.trim().toLowerCase() : "unknown") as
    | CompetitorPlatform
    | string;
  const safePlatform: CompetitorPlatform =
    platform === "shopify" || platform === "amazon" || platform === "aliexpress"
      ? platform
      : "unknown";
  const inferred_title = typeof o.inferred_title === "string" ? o.inferred_title.trim() : "";
  const selling_points = parseStringArray(o.selling_points);
  const features = parseStringArray(o.features);
  const tone_notes = typeof o.tone_notes === "string" ? o.tone_notes.trim() : undefined;
  if (!source_url && !inferred_title && selling_points.length === 0) return null;
  return {
    source_index,
    source_url,
    platform: safePlatform,
    inferred_title: inferred_title || "(Untitled)",
    selling_points,
    features,
    tone_notes: tone_notes || undefined,
  };
}

function parseAnalysisResult(raw: string, pages: ScrapedCompetitorPage[]): CompetitorAnalysisResult {
  const o = parseModelJsonObject(raw);
  const highlightsRaw = o.competitor_highlights;
  const highlights: CompetitorHighlight[] = [];
  if (Array.isArray(highlightsRaw)) {
    highlightsRaw.forEach((item, i) => {
      if (!item || typeof item !== "object") return;
      const h = parseHighlight(item as Record<string, unknown>, i);
      if (h) highlights.push(h);
    });
  }

  // Ensure one row per scraped page when model returns fewer
  if (highlights.length < pages.length) {
    for (let i = 0; i < pages.length; i++) {
      if (highlights.some((h) => h.source_index === i)) continue;
      highlights.push({
        source_index: i,
        source_url: pages[i].url,
        platform: pages[i].platform,
        inferred_title: pages[i].pageTitle || "Unknown",
        selling_points: [],
        features: [],
        tone_notes: "Limited structured extraction from HTML; see raw scrape warnings.",
      });
    }
    highlights.sort((a, b) => a.source_index - b.source_index);
  }

  const recsRaw = o.recommendations;
  const recommendations: CompetitorRecommendation[] = [];
  if (Array.isArray(recsRaw)) {
    for (const item of recsRaw) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      const suggestion = typeof r.suggestion === "string" ? r.suggestion.trim() : "";
      if (!suggestion) continue;
      recommendations.push({
        area: parseArea(r.area),
        suggestion,
      });
    }
  }

  const comparison_summary =
    typeof o.comparison_summary === "string" ? o.comparison_summary.trim() : "";

  return {
    competitor_highlights: highlights,
    your_product_strengths: parseStringArray(o.your_product_strengths),
    gaps_vs_competitors: parseStringArray(o.gaps_vs_competitors),
    recommendations,
    comparison_summary: comparison_summary || "Analysis complete — see highlights and recommendations.",
  };
}

export async function analyzeCompetitorsWithAi(input: {
  merchantTitle: string;
  merchantDescription: string;
  pages: ScrapedCompetitorPage[];
  openAiContext?: OpenAiCallContext;
}): Promise<CompetitorAnalysisResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim()) {
    throw new Error("Missing OPENAI_API_KEY");
  }

  const key = input.openAiContext?.rateLimitKey;
  if (key) consumeOpenAiRateLimit(key);

  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  const competitorBlocks = input.pages.map((p, i) => ({
    index: i,
    url: p.finalUrl,
    platform: p.platform,
    page_title: p.pageTitle,
    scrape_warning: p.warning ?? null,
    text_excerpt: p.snippetForModel,
  }));

  const userPayload = {
    your_product: {
      title: input.merchantTitle.trim(),
      description_plain_text: input.merchantDescription.trim().slice(0, 8000),
    },
    competitors: competitorBlocks,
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
        temperature: 0.45,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: JSON.stringify(userPayload) },
        ],
      }),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown error";
    logError("openai.transport", msg, {
      operation: "analyzeCompetitorsWithAi",
      shop: input.openAiContext?.shop,
    });
    throw new Error(`Could not reach OpenAI: ${msg}`);
  }

  const body = await readOpenAiChatResponse(res, {
    operation: "analyzeCompetitorsWithAi",
    shop: input.openAiContext?.shop,
    model,
  });
  const raw = body.choices?.[0]?.message?.content;
  if (raw == null || String(raw).trim() === "") {
    throw new Error("OpenAI returned an empty message.");
  }

  return parseAnalysisResult(String(raw), input.pages);
}
