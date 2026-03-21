import { parseModelJsonObject } from "./parse-ai-json";
import { logError } from "./app-log.server";
import {
  buildOpenAiCacheKey,
  consumeOpenAiRateLimit,
  getOpenAiCacheJson,
  setOpenAiCacheJson,
} from "./openai-guard.server";
import { readOpenAiChatResponse } from "./openai-response.server";
import type { OpenAiCallContext } from "./ai-copy.server";

export type RegionSeoProfile = {
  regionCode: string;
  label: string;
  localizedKeywords: string[];
  hreflangHint?: string;
  suggestedMetaTitle: string;
  suggestedMetaDescription: string;
};

/**
 * Stored on product (seo) + metafield JSON. Regional rows are recommendations — Shopify has one SEO title/description per product unless using Markets with separate resources.
 */
export type SeoGeoBundle = {
  metaTitle: string;
  metaDescription: string;
  regions: RegionSeoProfile[];
  /** Dense, factual copy for LLM shopping / answer engines (ChatGPT-style retrieval). */
  chatgptShoppingSheet: string;
  /** Alternate framing with explicit attribute lines for Gemini-style parsing. */
  geminiShoppingSheet: string;
  /** Suggested Product JSON-LD object as a JSON string (merchant may paste into theme). */
  jsonLdProductSnippet: string;
};

const SYSTEM = `You are an ecommerce SEO and international growth specialist.

Return ONE JSON object only (no markdown), with keys:
- "metaTitle": string, ≤70 characters, primary listing (default/English-style unless product is clearly single-locale)
- "metaDescription": string, ≤155 characters, compelling SERP snippet
- "regions": array of objects, one per target region requested. Each object:
  - "regionCode": string (e.g. US, GB, DE, JP)
  - "label": string (human-readable market name)
  - "localizedKeywords": array of 4-10 strings (mix of local language + English where appropriate for that market)
  - "hreflangHint": optional string (e.g. suggested hreflang or locale note)
  - "suggestedMetaTitle": string, ≤70 chars tuned for that region/language
  - "suggestedMetaDescription": string, ≤155 chars for that region
- "chatgptShoppingSheet": string, 120-400 words, neutral factual "product card" for AI shopping assistants: who it's for, key specs, differentiators, care/compliance if relevant, no fake reviews, no medical claims unless notes support
- "geminiShoppingSheet": string, similar length but with labeled lines like "Product:", "Ideal customer:", "Key facts:" for structured parsing
- "jsonLdProductSnippet": string, a single JSON **object** serialized as a string (valid JSON when parsed), suitable as Schema.org Product or subset (name, description, brand placeholder "MerchantBrand", offers as object with priceCurrency "USD" and price "0" if unknown)

Honor the merchant's target regions list. Use appropriate languages for localized keyword fields and regional meta suggestions. If a region code is ambiguous, pick a sensible default and mention in hreflangHint.

CTR: metaTitle and metaDescription should earn the click — clear benefit, honest specificity, no clickbait that the PDP cannot support.`;

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    .map((s) => s.trim());
}

function parseRegion(o: Record<string, unknown>): RegionSeoProfile | null {
  const regionCode = typeof o.regionCode === "string" ? o.regionCode.trim().toUpperCase() : "";
  const label = typeof o.label === "string" ? o.label.trim() : "";
  if (!regionCode || !label) return null;
  const localizedKeywords = parseStringArray(o.localizedKeywords);
  const hreflangHint =
    typeof o.hreflangHint === "string" ? o.hreflangHint.trim() : undefined;
  const suggestedMetaTitle =
    typeof o.suggestedMetaTitle === "string" ? o.suggestedMetaTitle.trim().slice(0, 70) : "";
  const suggestedMetaDescription =
    typeof o.suggestedMetaDescription === "string"
      ? o.suggestedMetaDescription.trim().slice(0, 160)
      : "";
  return {
    regionCode,
    label,
    localizedKeywords,
    hreflangHint: hreflangHint || undefined,
    suggestedMetaTitle: suggestedMetaTitle || label.slice(0, 70),
    suggestedMetaDescription:
      suggestedMetaDescription || `${label} — see storefront for details.`.slice(0, 160),
  };
}

function parseBundleFromModel(raw: string): SeoGeoBundle {
  const o = parseModelJsonObject(raw);
  const metaTitle = typeof o.metaTitle === "string" ? o.metaTitle.trim().slice(0, 70) : "";
  const metaDescription =
    typeof o.metaDescription === "string" ? o.metaDescription.trim().slice(0, 160) : "";
  const regionsRaw = o.regions;
  const regions: RegionSeoProfile[] = [];
  if (Array.isArray(regionsRaw)) {
    for (const item of regionsRaw) {
      if (!item || typeof item !== "object") continue;
      const r = parseRegion(item as Record<string, unknown>);
      if (r) regions.push(r);
    }
  }
  const chatgptShoppingSheet =
    typeof o.chatgptShoppingSheet === "string" ? o.chatgptShoppingSheet.trim() : "";
  const geminiShoppingSheet =
    typeof o.geminiShoppingSheet === "string" ? o.geminiShoppingSheet.trim() : "";
  const jsonLdProductSnippet =
    typeof o.jsonLdProductSnippet === "string" ? o.jsonLdProductSnippet.trim() : "{}";

  if (!metaTitle) {
    throw new Error('Model JSON must include non-empty "metaTitle".');
  }

  return {
    metaTitle,
    metaDescription: metaDescription || metaTitle.slice(0, 160),
    regions,
    chatgptShoppingSheet,
    geminiShoppingSheet,
    jsonLdProductSnippet: jsonLdProductSnippet || "{}",
  };
}

export async function generateSeoGeoBundle(input: {
  productTitle: string;
  productDescription: string;
  baseKeywords: string;
  targetRegions: string[];
  /** Affects cache key + primary meta language hint in user payload. */
  outputLanguage?: string;
  openAiContext?: OpenAiCallContext;
}): Promise<SeoGeoBundle> {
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

  const regions =
    input.targetRegions.length > 0
      ? input.targetRegions
      : ["US", "GB", "CA", "AU", "DE", "FR"];

  const desc = input.productDescription.trim().slice(0, 8000);
  const kw = input.baseKeywords.trim();
  const outLang = (input.outputLanguage || "en").trim().toLowerCase() || "en";
  const cacheKey = buildOpenAiCacheKey("seo_geo_bundle_v1", {
    title,
    description: desc.slice(0, 4000),
    keywords: kw,
    regions: regions.join(","),
    outputLanguage: outLang,
  });
  const cached = getOpenAiCacheJson<SeoGeoBundle>(cacheKey);
  if (cached?.metaTitle) return cached;

  const userPayload = {
    productTitle: title,
    productDescriptionPlain: desc,
    baseKeywords: kw,
    targetRegions: regions,
    primaryListingLanguage: outLang,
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
      operation: "generateSeoGeoBundle",
      shop: input.openAiContext?.shop,
    });
    throw new Error(`Could not reach OpenAI: ${msg}`);
  }

  const body = await readOpenAiChatResponse(res, {
    operation: "generateSeoGeoBundle",
    shop: input.openAiContext?.shop,
    model,
  });
  const raw = body.choices?.[0]?.message?.content;
  if (raw == null || String(raw).trim() === "") {
    throw new Error("OpenAI returned an empty message.");
  }

  const bundle = parseBundleFromModel(String(raw));
  setOpenAiCacheJson(cacheKey, bundle);
  return bundle;
}
