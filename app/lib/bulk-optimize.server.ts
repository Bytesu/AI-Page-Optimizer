import type { PrismaClient } from "@prisma/client";
import { ANALYTICS_KIND, logAnalyticsEvent } from "./app-analytics.server";
import { generateStructuredProductContent } from "./ai-copy.server";
import { htmlToPlainText } from "./description-preview";
import { analyzeProductUpdatePayload } from "./shopify-admin-response";
import { structuredContentToDescriptionHtml } from "./structured-to-html";

type AdminGraphql = {
  graphql: (
    query: string,
    options?: { variables?: Record<string, unknown> },
  ) => Promise<Response>;
};

export type BulkProductResult = {
  productId: string;
  title: string;
  ok: boolean;
  error?: string;
};

function maxPerRun(): number {
  const n = Number(process.env.BULK_OPTIMIZE_MAX_PER_RUN);
  if (Number.isFinite(n) && n >= 1 && n <= 100) return Math.floor(n);
  return 25;
}

/** Exported for UI copy and cron scheduling caps. */
export function getBulkOptimizeMaxPerRun(): number {
  return maxPerRun();
}

async function graphqlProductUpdate(
  admin: AdminGraphql,
  productGid: string,
  descriptionHtml: string,
  shop?: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  let response: Response;
  try {
    response = await admin.graphql(
      `#graphql
        mutation BulkProductDescription($product: ProductUpdateInput!) {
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
            id: productGid,
            descriptionHtml,
          },
        },
      },
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Unknown error";
    return { ok: false, message: `Shopify request failed: ${msg}` };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, message: `Shopify returned non-JSON (HTTP ${response.status}).` };
  }

  if (!response.ok) {
    const analyzed = analyzeProductUpdatePayload(payload, {
      shop,
      operation: "bulkProductDescriptionUpdate",
    });
    const detail = analyzed.ok === false ? analyzed.message : `HTTP ${response.status}`;
    return { ok: false, message: detail };
  }

  const analyzed = analyzeProductUpdatePayload(payload, {
    shop,
    operation: "bulkProductDescriptionUpdate",
  });
  if (!analyzed.ok) {
    return { ok: false, message: analyzed.message };
  }
  return { ok: true };
}

async function optimizeOne(
  admin: AdminGraphql,
  productGid: string,
  title: string,
  descriptionHtml: string,
  shop: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const plain = htmlToPlainText(descriptionHtml);
  if (!title.trim()) {
    return { ok: false, message: "Product has no title." };
  }

  let structured;
  try {
    structured = await generateStructuredProductContent({
      productTitle: title.trim(),
      productDescription: plain,
      keywords: "",
      outputLanguage: "en",
      openAiContext: { rateLimitKey: shop, shop },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "OpenAI failed.";
    return { ok: false, message: msg };
  }

  const nextHtml = structuredContentToDescriptionHtml(structured);
  if (!nextHtml.trim()) {
    return { ok: false, message: "Generated HTML was empty." };
  }

  return graphqlProductUpdate(admin, productGid, nextHtml, shop);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function runBulkOptimization(input: {
  prisma: PrismaClient;
  admin: AdminGraphql;
  shop: string;
  productGids: string[];
  triggeredBy: "merchant" | "cron";
}): Promise<{
  jobId: string;
  results: BulkProductResult[];
  capped: boolean;
  attempted: number;
  message: string;
}> {
  const limit = maxPerRun();
  const target = input.productGids.slice(0, limit);
  const capped = input.productGids.length > limit;

  const job = await input.prisma.bulkOptimizationJob.create({
    data: {
      shop: input.shop,
      status: "running",
      triggeredBy: input.triggeredBy,
      productsTarget: target.length,
      productsOk: 0,
      productsFailed: 0,
    },
  });

  const results: BulkProductResult[] = [];
  let ok = 0;
  let failed = 0;

  try {
    for (let i = 0; i < target.length; i++) {
      const gid = target[i];
      const validGid = /^gid:\/\/shopify\/Product\/\d+$/.test(gid);
      if (!validGid) {
        logAnalyticsEvent({
          shop: input.shop,
          kind: ANALYTICS_KIND.BULK_AI_ERR,
          productGid: gid,
          detail: "invalid_product_gid",
        });
        results.push({
          productId: gid,
          title: "",
          ok: false,
          error: "Invalid product id.",
        });
        failed++;
        continue;
      }

      let title = "";
      let descriptionHtml = "";
      try {
        const res = await input.admin.graphql(
          `#graphql
            query BulkOneProduct($id: ID!) {
              product(id: $id) {
                title
                descriptionHtml
              }
            }`,
          { variables: { id: gid } },
        );
        const body = await res.json();
        const p = body.data?.product as
          | { title?: string; descriptionHtml?: string | null }
          | null
          | undefined;
        title = p?.title ?? "";
        descriptionHtml = p?.descriptionHtml ?? "";
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Load failed";
        logAnalyticsEvent({
          shop: input.shop,
          kind: ANALYTICS_KIND.BULK_AI_ERR,
          productGid: gid,
          detail: msg.slice(0, 200),
        });
        results.push({ productId: gid, title: "", ok: false, error: msg });
        failed++;
        continue;
      }

      const outcome = await optimizeOne(input.admin, gid, title, descriptionHtml, input.shop);
      if (outcome.ok) {
        logAnalyticsEvent({
          shop: input.shop,
          kind: ANALYTICS_KIND.BULK_AI_OK,
          productGid: gid,
          detail: "description_updated",
        });
        results.push({ productId: gid, title, ok: true });
        ok++;
      } else {
        logAnalyticsEvent({
          shop: input.shop,
          kind: ANALYTICS_KIND.BULK_AI_ERR,
          productGid: gid,
          detail: outcome.message.slice(0, 200),
        });
        results.push({ productId: gid, title, ok: false, error: outcome.message });
        failed++;
      }

      if (i < target.length - 1) {
        await sleep(400);
      }
    }

    const message = `Updated ${ok} of ${target.length} product(s).${capped ? ` (${input.productGids.length - limit} not processed — per-run limit ${limit})` : ""}`;

    await input.prisma.bulkOptimizationJob.update({
      where: { id: job.id },
      data: {
        status: "completed",
        completedAt: new Date(),
        productsOk: ok,
        productsFailed: failed,
        message,
        detailsJson: JSON.stringify(results),
      },
    });

    return { jobId: job.id, results, capped, attempted: target.length, message };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Bulk job failed.";
    await input.prisma.bulkOptimizationJob.update({
      where: { id: job.id },
      data: {
        status: "failed",
        completedAt: new Date(),
        productsOk: ok,
        productsFailed: failed,
        message: msg,
        detailsJson: JSON.stringify(results),
      },
    });
    throw e;
  }
}
