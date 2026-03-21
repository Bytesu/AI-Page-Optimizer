import { json } from "@remix-run/node";
import type { StructuredContentVariation } from "./ai-copy.server";
import {
  generateStructuredProductContent,
  generateStructuredVariationSet,
} from "./ai-copy.server";
import { draftToStructured, type StructuredEditorDraft } from "./structured-draft";
import type { SeoGeoBundle } from "./seo-geo-ai.server";
import { generateSeoGeoBundle } from "./seo-geo-ai.server";
import { analyzeMetafieldsSetPayload } from "./shopify-metafields.server";
import { structuredContentToDescriptionHtml } from "./structured-to-html";
import prisma from "../db.server";
import { touchProductContentLocale } from "./product-content-locale.server";
import { analyzeProductUpdatePayload } from "./shopify-admin-response";
import { parseOutputLang } from "./output-languages";
import {
  ANALYTICS_KIND,
  logAnalyticsEvent,
  parseContextProductGid,
} from "./app-analytics.server";
import { dispatchIntegrationWebhooks } from "./integration-webhooks.server";
import { planFeatures } from "./subscription-plan";
import { getSubscriptionTierForShop } from "./subscription.server";

export type GeneratorActionData =
  | {
      ok: true;
      intent: "generateStructured";
      variations: StructuredContentVariation[];
      structuredGenerationMode?: "basic" | "cro";
    }
  | { ok: true; intent: "applyStructured"; productId: string }
  | { ok: true; intent: "generateSeoGeo"; bundle: SeoGeoBundle }
  | { ok: true; intent: "applySeoGeo"; productId: string }
  | { ok: false; message: string };

type AdminFromRemix = {
  graphql: (
    query: string,
    options?: { variables?: Record<string, unknown> },
  ) => Promise<Response>;
};

export async function handleGeneratorAction(
  request: Request,
  admin: AdminFromRemix,
  shop: string,
): Promise<Response> {
  const form = await request.formData();
  const intent = String(form.get("intent") || "");

  if (intent === "generateStructured") {
    const productTitle = String(form.get("productTitle") || "").trim();
    const productDescription = String(form.get("productDescription") || "");
    const keywords = String(form.get("keywords") || "");
    let outputLanguage = parseOutputLang(String(form.get("outputLanguage") || "en"));
    const ctxGid = parseContextProductGid(form);
    const tier = await getSubscriptionTierForShop(shop);
    const pf = planFeatures(tier);
    if (!pf.multiLanguage) {
      outputLanguage = "en";
    }

    if (!productTitle) {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.STRUCTURED_GENERATE_ERR,
        productGid: ctxGid,
        language: outputLanguage,
        detail: "validation:missing_title",
      });
      return json<GeneratorActionData>(
        { ok: false, message: "Product title is required." },
        { status: 400 },
      );
    }

    if (!process.env.OPENAI_API_KEY?.trim()) {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.STRUCTURED_GENERATE_ERR,
        productGid: ctxGid,
        language: outputLanguage,
        detail: "missing_openai_key",
      });
      return json<GeneratorActionData>(
        { ok: false, message: "Add OPENAI_API_KEY to your environment to generate content." },
        { status: 400 },
      );
    }

    try {
      if (!pf.conversionScoring3Variations) {
        const structured = await generateStructuredProductContent({
          productTitle,
          productDescription,
          keywords,
          outputLanguage: "en",
          openAiContext: { rateLimitKey: shop, shop },
        });
        const single: StructuredContentVariation = {
          ...structured,
          conversion_score: 0,
          score_rationale: "",
          improvements: {},
        };
        logAnalyticsEvent({
          shop,
          kind: ANALYTICS_KIND.STRUCTURED_GENERATE_OK,
          productGid: ctxGid,
          language: "en",
          detail: "basic_single",
        });
        dispatchIntegrationWebhooks(shop, "content.generated", {
          channel: "structured",
          productGid: ctxGid,
          language: "en",
          detail: "basic_single",
          variationCount: 1,
          structuredMode: "basic",
        });
        void touchProductContentLocale(prisma, {
          shop,
          productGid: ctxGid,
          outputLanguage: "en",
          touch: "structured_generated",
        });
        return json<GeneratorActionData>({
          ok: true,
          intent: "generateStructured",
          variations: [single],
          structuredGenerationMode: "basic",
        });
      }

      const { variations, feedbackOptimized } = await generateStructuredVariationSet({
        productTitle,
        productDescription,
        keywords,
        outputLanguage,
        openAiContext: { rateLimitKey: shop, shop },
        // Fetch historical feedback for this product to guide recommendations
        historicalFeedback: await prisma.variationFeedback.findMany({
          where: {
            shop,
            outputLanguage,
          },
          orderBy: { createdAt: "desc" },
          take: 100, // Analyze last 100 feedback entries
        }),
      });
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.STRUCTURED_GENERATE_OK,
        productGid: ctxGid,
        language: outputLanguage,
        detail: `variations=${variations.length}${feedbackOptimized ? "_feedback_optimized" : ""}`,
      });
      dispatchIntegrationWebhooks(shop, "content.generated", {
        channel: "structured",
        productGid: ctxGid,
        language: outputLanguage,
        detail: `variations=${variations.length}`,
        variationCount: variations.length,
        structuredMode: "cro",
      });
      void touchProductContentLocale(prisma, {
        shop,
        productGid: ctxGid,
        outputLanguage,
        touch: "structured_generated",
      });
      return json<GeneratorActionData>({
        ok: true,
        intent: "generateStructured",
        variations,
        structuredGenerationMode: "cro",
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Generation failed.";
      const status = message.includes("Product title is required") ? 400 : 502;
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.STRUCTURED_GENERATE_ERR,
        productGid: ctxGid,
        language: outputLanguage,
        detail: message,
      });
      return json<GeneratorActionData>({ ok: false, message }, { status });
    }
  }

  if (intent === "applyStructured") {
    const saveOutputLang = parseOutputLang(String(form.get("outputLanguage") || "en"));
    const productId = String(form.get("productId") || "").trim();
    if (!productId) {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.STRUCTURED_SAVE_ERR,
        detail: "validation:no_product",
      });
      return json<GeneratorActionData>(
        { ok: false, message: "Select a product before saving." },
        { status: 400 },
      );
    }

    if (!/^gid:\/\/shopify\/Product\/\d+$/.test(productId)) {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.STRUCTURED_SAVE_ERR,
        productGid: productId,
        detail: "validation:invalid_product_gid",
      });
      return json<GeneratorActionData>(
        { ok: false, message: "Invalid product id." },
        { status: 400 },
      );
    }

    const draft: StructuredEditorDraft = {
      headline: String(form.get("structuredHeadline") || ""),
      pain_point: String(form.get("structuredPainPoint") || ""),
      benefitsText: String(form.get("structuredBenefitsText") || ""),
      featuresText: String(form.get("structuredFeaturesText") || ""),
      useCasesText: String(form.get("structuredUseCasesText") || ""),
      cta: String(form.get("structuredCta") || ""),
    };

    const content = draftToStructured(draft);
    const descriptionHtml = structuredContentToDescriptionHtml(content);

    if (!descriptionHtml.trim()) {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.STRUCTURED_SAVE_ERR,
        productGid: productId,
        detail: "validation:empty_description_html",
      });
      return json<GeneratorActionData>(
        { ok: false, message: "Add some structured content before updating the product." },
        { status: 400 },
      );
    }

    let response: Response;
    try {
      response = await admin.graphql(
        `#graphql
        mutation ApplyStructuredDescription($product: ProductUpdateInput!) {
          productUpdate(product: $product) {
            product {
              id
            }
            userErrors {
              field
              message
            }
          }
        }`,
        {
          variables: {
            product: {
              id: productId,
              descriptionHtml,
            },
          },
        },
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unknown error";
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.STRUCTURED_SAVE_ERR,
        productGid: productId,
        detail: msg,
      });
      return json<GeneratorActionData>(
        { ok: false, message: `Shopify request failed: ${msg}` },
        { status: 503 },
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.STRUCTURED_SAVE_ERR,
        productGid: productId,
        detail: `non_json_body_http_${response.status}`,
      });
      return json<GeneratorActionData>(
        {
          ok: false,
          message: `Shopify returned a non-JSON body (HTTP ${response.status}).`,
        },
        { status: 502 },
      );
    }

    if (!response.ok) {
      const analyzed = analyzeProductUpdatePayload(payload, {
        shop,
        operation: "applyStructured",
      });
      const detail =
        analyzed.ok === false
          ? analyzed.message
          : `HTTP ${response.status}`;
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.STRUCTURED_SAVE_ERR,
        productGid: productId,
        detail,
      });
      return json<GeneratorActionData>(
        { ok: false, message: `Shopify error: ${detail}` },
        { status: response.status >= 400 && response.status < 600 ? response.status : 502 },
      );
    }

    const analyzed = analyzeProductUpdatePayload(payload, {
      shop,
      operation: "applyStructured",
    });
    if (!analyzed.ok) {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.STRUCTURED_SAVE_ERR,
        productGid: productId,
        detail: analyzed.message,
      });
      return json<GeneratorActionData>(
        { ok: false, message: analyzed.message },
        { status: 400 },
      );
    }

    logAnalyticsEvent({
      shop,
      kind: ANALYTICS_KIND.STRUCTURED_SAVE_OK,
      productGid: analyzed.productId,
      detail: "description_updated",
    });
    dispatchIntegrationWebhooks(shop, "content.updated", {
      channel: "structured",
      productGid: analyzed.productId,
      detail: "description_updated",
    });
    void touchProductContentLocale(prisma, {
      shop,
      productGid: analyzed.productId,
      outputLanguage: saveOutputLang,
      touch: "structured_saved",
    });

    // Record variation feedback entry (for later collection via email/UI)
    const appliedVariationIndex = String(form.get("appliedVariationIndex") || "").trim();
    if (appliedVariationIndex && /^\d+$/.test(appliedVariationIndex)) {
      void prisma.variationFeedback.create({
        data: {
          shop,
          productGid: analyzed.productId,
          outputLanguage: saveOutputLang,
          variationIndex: parseInt(appliedVariationIndex, 10),
          rating: undefined, // Will be collected later via feedback mechanism
          savedAt: new Date(),
        },
      }).catch((err: unknown) => {
        console.error(
          `Failed to record VariationFeedback for ${shop}/${analyzed.productId}:`,
          err,
        );
      });
    }

    return json<GeneratorActionData>({
      ok: true,
      intent: "applyStructured",
      productId: analyzed.productId,
    });
  }

  if (intent === "generateSeoGeo") {
    const tierSeo = await getSubscriptionTierForShop(shop);
    const pfSeo = planFeatures(tierSeo);
    if (!pfSeo.seoGeo) {
      return json<GeneratorActionData>(
        {
          ok: false,
          message: "SEO / GEO requires a Pro or Advanced plan. Open Billing to upgrade.",
        },
        { status: 402 },
      );
    }
    let seoGenLang = parseOutputLang(String(form.get("outputLanguage") || "en"));
    if (!pfSeo.multiLanguage) {
      seoGenLang = "en";
    }
    const productTitle = String(form.get("productTitle") || "").trim();
    const productDescription = String(form.get("productDescription") || "");
    const keywords = String(form.get("keywords") || "");
    const targetRegionsText = String(form.get("targetRegions") || "");
    const ctxGid = parseContextProductGid(form);
    const parts = targetRegionsText
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 15);
    const targetRegions = parts.length > 0 ? parts : ["US", "GB", "DE", "FR"];

    if (!productTitle) {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.SEO_GENERATE_ERR,
        productGid: ctxGid,
        detail: "validation:missing_title",
      });
      return json<GeneratorActionData>(
        { ok: false, message: "Product title is required." },
        { status: 400 },
      );
    }

    if (!process.env.OPENAI_API_KEY?.trim()) {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.SEO_GENERATE_ERR,
        productGid: ctxGid,
        detail: "missing_openai_key",
      });
      return json<GeneratorActionData>(
        { ok: false, message: "Add OPENAI_API_KEY to your environment to generate SEO." },
        { status: 400 },
      );
    }

    try {
      const bundle = await generateSeoGeoBundle({
        productTitle,
        productDescription,
        baseKeywords: keywords,
        targetRegions,
        outputLanguage: seoGenLang,
        openAiContext: { rateLimitKey: shop, shop },
      });
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.SEO_GENERATE_OK,
        productGid: ctxGid,
        detail: `regions=${bundle.regions.length}`,
      });
      dispatchIntegrationWebhooks(shop, "content.generated", {
        channel: "seo",
        productGid: ctxGid,
        detail: `regions=${bundle.regions.length}`,
        regionCount: bundle.regions.length,
      });
      void touchProductContentLocale(prisma, {
        shop,
        productGid: ctxGid,
        outputLanguage: seoGenLang,
        touch: "seo_generated",
      });
      return json<GeneratorActionData>({ ok: true, intent: "generateSeoGeo", bundle });
    } catch (e) {
      const message = e instanceof Error ? e.message : "SEO generation failed.";
      const status = message.includes("Product title is required") ? 400 : 502;
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.SEO_GENERATE_ERR,
        productGid: ctxGid,
        detail: message,
      });
      return json<GeneratorActionData>({ ok: false, message }, { status });
    }
  }

  if (intent === "applySeoGeo") {
    if (!planFeatures(await getSubscriptionTierForShop(shop)).seoGeo) {
      return json<GeneratorActionData>(
        {
          ok: false,
          message: "Saving SEO / GEO requires a Pro or Advanced plan. Open Billing to upgrade.",
        },
        { status: 402 },
      );
    }
    const productId = String(form.get("productId") || "").trim();
    if (!productId) {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.SEO_SAVE_ERR,
        detail: "validation:no_product",
      });
      return json<GeneratorActionData>(
        { ok: false, message: "Select a product before saving SEO." },
        { status: 400 },
      );
    }

    if (!/^gid:\/\/shopify\/Product\/\d+$/.test(productId)) {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.SEO_SAVE_ERR,
        productGid: productId,
        detail: "validation:invalid_product_gid",
      });
      return json<GeneratorActionData>(
        { ok: false, message: "Invalid product id." },
        { status: 400 },
      );
    }

    const tierSeoSave = await getSubscriptionTierForShop(shop);
    let seoSaveOutputLang = parseOutputLang(String(form.get("outputLanguage") || "en"));
    if (!planFeatures(tierSeoSave).multiLanguage) {
      seoSaveOutputLang = "en";
    }

    const metaTitle = String(form.get("seoMetaTitle") || "").trim().slice(0, 70);
    const metaDescription = String(form.get("seoMetaDescription") || "").trim().slice(0, 160);
    const bundleJson = String(form.get("seoBundleJson") || "").trim();

    if (!metaTitle) {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.SEO_SAVE_ERR,
        productGid: productId,
        detail: "validation:missing_meta_title",
      });
      return json<GeneratorActionData>(
        { ok: false, message: "Meta title is required (generate or type one)." },
        { status: 400 },
      );
    }

    let response: Response;
    try {
      response = await admin.graphql(
        `#graphql
        mutation ApplyProductSeo($product: ProductUpdateInput!) {
          productUpdate(product: $product) {
            product {
              id
            }
            userErrors {
              field
              message
            }
          }
        }`,
        {
          variables: {
            product: {
              id: productId,
              seo: {
                title: metaTitle,
                description: metaDescription,
              },
            },
          },
        },
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unknown error";
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.SEO_SAVE_ERR,
        productGid: productId,
        detail: msg,
      });
      return json<GeneratorActionData>(
        { ok: false, message: `Shopify request failed: ${msg}` },
        { status: 503 },
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.SEO_SAVE_ERR,
        productGid: productId,
        detail: `non_json_body_http_${response.status}`,
      });
      return json<GeneratorActionData>(
        {
          ok: false,
          message: `Shopify returned a non-JSON body (HTTP ${response.status}).`,
        },
        { status: 502 },
      );
    }

    if (!response.ok) {
      const analyzed = analyzeProductUpdatePayload(payload, {
        shop,
        operation: "applySeoGeo",
      });
      const detail =
        analyzed.ok === false
          ? analyzed.message
          : `HTTP ${response.status}`;
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.SEO_SAVE_ERR,
        productGid: productId,
        detail,
      });
      return json<GeneratorActionData>(
        { ok: false, message: `Shopify error: ${detail}` },
        { status: response.status >= 400 && response.status < 600 ? response.status : 502 },
      );
    }

    const analyzed = analyzeProductUpdatePayload(payload, {
      shop,
      operation: "applySeoGeo",
    });
    if (!analyzed.ok) {
      logAnalyticsEvent({
        shop,
        kind: ANALYTICS_KIND.SEO_SAVE_ERR,
        productGid: productId,
        detail: analyzed.message,
      });
      return json<GeneratorActionData>(
        { ok: false, message: analyzed.message },
        { status: 400 },
      );
    }

    if (bundleJson) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(bundleJson);
      } catch {
        logAnalyticsEvent({
          shop,
          kind: ANALYTICS_KIND.SEO_SAVE_ERR,
          productGid: analyzed.productId,
          detail: "partial:seo_saved_invalid_bundle_json",
        });
        return json<GeneratorActionData>(
          { ok: false, message: "SEO bundle JSON is invalid." },
          { status: 400 },
        );
      }
      const value = JSON.stringify(parsed);
      if (value.length > 1_500_000) {
        logAnalyticsEvent({
          shop,
          kind: ANALYTICS_KIND.SEO_SAVE_ERR,
          productGid: analyzed.productId,
          detail: "partial:seo_saved_bundle_too_large",
        });
        return json<GeneratorActionData>(
          { ok: false, message: "SEO bundle is too large for a metafield." },
          { status: 400 },
        );
      }

      let mfRes: Response;
      try {
        mfRes = await admin.graphql(
          `#graphql
          mutation SetSeoGeoMetafield($metafields: [MetafieldsSetInput!]!) {
            metafieldsSet(metafields: $metafields) {
              metafields {
                id
              }
              userErrors {
                field
                message
              }
            }
          }`,
          {
            variables: {
              metafields: [
                {
                  ownerId: productId,
                  namespace: "ai_page_optimizer",
                  key: "seo_geo_bundle",
                  type: "json",
                  value,
                },
              ],
            },
          },
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Unknown error";
        logAnalyticsEvent({
          shop,
          kind: ANALYTICS_KIND.SEO_SAVE_ERR,
          productGid: analyzed.productId,
          detail: `partial:seo_saved_metafield_request_failed:${msg}`,
        });
        return json<GeneratorActionData>(
          {
            ok: false,
            message: `SEO title/description saved, but metafield request failed: ${msg}`,
          },
          { status: 503 },
        );
      }

      let mfPayload: unknown;
      try {
        mfPayload = await mfRes.json();
      } catch {
        logAnalyticsEvent({
          shop,
          kind: ANALYTICS_KIND.SEO_SAVE_ERR,
          productGid: analyzed.productId,
          detail: "partial:seo_saved_metafield_non_json",
        });
        return json<GeneratorActionData>(
          {
            ok: false,
            message:
              "SEO title/description saved, but Shopify returned a non-JSON body for metafields.",
          },
          { status: 502 },
        );
      }

      if (!mfRes.ok) {
        const mfAnalyzed = analyzeMetafieldsSetPayload(mfPayload);
        const detail =
          mfAnalyzed.ok === false
            ? mfAnalyzed.message
            : `HTTP ${mfRes.status}`;
        logAnalyticsEvent({
          shop,
          kind: ANALYTICS_KIND.SEO_SAVE_ERR,
          productGid: analyzed.productId,
          detail: `partial:seo_saved_metafield_http:${detail}`,
        });
        return json<GeneratorActionData>(
          {
            ok: false,
            message: `SEO fields saved, but AI bundle metafield failed: ${detail}`,
          },
          { status: mfRes.status >= 400 && mfRes.status < 600 ? mfRes.status : 502 },
        );
      }

      const mfAnalyzed = analyzeMetafieldsSetPayload(mfPayload);
      if (!mfAnalyzed.ok) {
        logAnalyticsEvent({
          shop,
          kind: ANALYTICS_KIND.SEO_SAVE_ERR,
          productGid: analyzed.productId,
          detail: `partial:seo_saved_metafield_user_error:${mfAnalyzed.message}`,
        });
        return json<GeneratorActionData>(
          {
            ok: false,
            message: `SEO fields saved, but metafield error: ${mfAnalyzed.message}`,
          },
          { status: 400 },
        );
      }
    }

    logAnalyticsEvent({
      shop,
      kind: ANALYTICS_KIND.SEO_SAVE_OK,
      productGid: analyzed.productId,
      detail: bundleJson ? "seo_and_bundle_metafield" : "seo_only",
    });
    dispatchIntegrationWebhooks(shop, "content.updated", {
      channel: "seo",
      productGid: analyzed.productId,
      detail: bundleJson ? "seo_and_bundle_metafield" : "seo_only",
    });
    void touchProductContentLocale(prisma, {
      shop,
      productGid: analyzed.productId,
      outputLanguage: seoSaveOutputLang,
      touch: "seo_saved",
    });
    return json<GeneratorActionData>({
      ok: true,
      intent: "applySeoGeo",
      productId: analyzed.productId,
    });
  }

  return json<GeneratorActionData>({ ok: false, message: "Unknown action." }, { status: 400 });
}
