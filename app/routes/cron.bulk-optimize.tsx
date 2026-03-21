import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import prisma from "../db.server";
import { fetchProductsWithHealth } from "../lib/bulk-products-query.server";
import { getBulkOptimizeMaxPerRun, runBulkOptimization } from "../lib/bulk-optimize.server";
import { planFeatures } from "../lib/subscription-plan";
import { getSubscriptionTierForShop } from "../lib/subscription.server";
import shopify from "../shopify.server";

export const loader = () =>
  json({ error: "POST JSON to this URL with Authorization: Bearer CRON_SECRET" }, { status: 405 });

/**
 * Scheduled bulk optimization. Secured with CRON_SECRET.
 * Body: { "shop": "store.myshopify.com", "maxProducts"?: number, "onlyLowScore"?: boolean }
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, { status: 405 });
  }

  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return json({ ok: false, error: "CRON_SECRET is not configured" }, { status: 503 });
  }

  const auth = request.headers.get("Authorization")?.trim();
  if (auth !== `Bearer ${secret}`) {
    return json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: { shop?: string; maxProducts?: number; onlyLowScore?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const shop = String(body.shop || "").trim();
  if (!shop || !shop.includes(".")) {
    return json({ ok: false, error: "Invalid shop domain" }, { status: 400 });
  }

  let admin;
  try {
    const ctx = await shopify.unauthenticated.admin(shop);
    admin = ctx.admin;
  } catch {
    return json(
      { ok: false, error: "No offline session for this shop — open the app once to install." },
      { status: 404 },
    );
  }

  const onlyLow = body.onlyLowScore !== false;
  const hardCap = getBulkOptimizeMaxPerRun();
  const requested = Number.isFinite(Number(body.maxProducts))
    ? Math.max(1, Math.floor(Number(body.maxProducts)))
    : 15;
  const batchSize = Math.min(requested, hardCap, 100);

  let scanned;
  try {
    scanned = await fetchProductsWithHealth(admin);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Product scan failed";
    return json({ ok: false, error: msg }, { status: 502 });
  }

  const lowIds = scanned.filter((r) => r.health.isLowConverting).map((r) => r.id);
  const chosen = onlyLow ? lowIds : scanned.map((r) => r.id);
  const slice = chosen.slice(0, batchSize);

  if (slice.length === 0) {
    await prisma.bulkOptimizationJob.create({
      data: {
        shop,
        status: "completed",
        completedAt: new Date(),
        triggeredBy: "cron",
        productsTarget: 0,
        productsOk: 0,
        productsFailed: 0,
        message: onlyLow
          ? "Cron: no low-scoring products found in the scanned catalog."
          : "Cron: no products in scan range.",
      },
    });
    return json({
      ok: true,
      jobId: null,
      processed: 0,
      message: "No products to update",
    });
  }

  if (!process.env.OPENAI_API_KEY?.trim()) {
    return json({ ok: false, error: "OPENAI_API_KEY is not set" }, { status: 503 });
  }

  const cronTier = await getSubscriptionTierForShop(shop);
  if (!planFeatures(cronTier).automationCron) {
    return json(
      {
        ok: false,
        error: "Scheduled bulk automation requires the Advanced plan (active subscription).",
      },
      { status: 402 },
    );
  }

  try {
    const { jobId, results, capped, attempted, message } = await runBulkOptimization({
      prisma,
      admin,
      shop,
      productGids: slice,
      triggeredBy: "cron",
    });
    return json({
      ok: true,
      jobId,
      attempted,
      capped,
      message,
      results,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Bulk job failed";
    return json({ ok: false, error: msg }, { status: 502 });
  }
};

export default function CronBulkOptimizeStub() {
  return (
    <p style={{ fontFamily: "system-ui", padding: 16 }}>
      This endpoint accepts POST requests with JSON only (cron / automation).
    </p>
  );
}
