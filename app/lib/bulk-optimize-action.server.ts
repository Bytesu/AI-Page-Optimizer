import { json } from "@remix-run/node";
import prisma from "../db.server";
import { runBulkOptimization, type BulkProductResult } from "./bulk-optimize.server";
import { planFeatures } from "./subscription-plan";
import { getSubscriptionTierForShop } from "./subscription.server";

type AdminGraphql = {
  graphql: (
    query: string,
    options?: { variables?: Record<string, unknown> },
  ) => Promise<Response>;
};

export type BulkOptimizeActionData =
  | {
      ok: true;
      jobId: string;
      results: BulkProductResult[];
      capped: boolean;
      attempted: number;
      message: string;
    }
  | { ok: false; message: string };

export async function handleBulkOptimizeAction(
  request: Request,
  admin: AdminGraphql,
  shop: string,
): Promise<Response> {
  const form = await request.formData();
  const intent = String(form.get("intent") || "");
  if (intent !== "bulkOptimize") {
    return json<BulkOptimizeActionData>({ ok: false, message: "Unknown action." }, { status: 400 });
  }

  if (!planFeatures(await getSubscriptionTierForShop(shop)).bulkOptimize) {
    return json<BulkOptimizeActionData>(
      {
        ok: false,
        message: "Bulk optimize requires the Advanced plan. Open Billing to upgrade.",
      },
      { status: 402 },
    );
  }

  let ids: string[];
  try {
    const raw = String(form.get("productIds") || "[]");
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) throw new Error("bad");
    ids = parsed.filter(
      (x): x is string => typeof x === "string" && /^gid:\/\/shopify\/Product\/\d+$/.test(x),
    );
  } catch {
    return json<BulkOptimizeActionData>(
      { ok: false, message: "Invalid product selection." },
      { status: 400 },
    );
  }

  if (ids.length === 0) {
    return json<BulkOptimizeActionData>(
      { ok: false, message: "Select at least one product." },
      { status: 400 },
    );
  }

  if (!process.env.OPENAI_API_KEY?.trim()) {
    return json<BulkOptimizeActionData>(
      { ok: false, message: "Add OPENAI_API_KEY to run bulk optimization." },
      { status: 400 },
    );
  }

  try {
    const { jobId, results, capped, attempted, message } = await runBulkOptimization({
      prisma,
      admin,
      shop,
      productGids: ids,
      triggeredBy: "merchant",
    });

    return json<BulkOptimizeActionData>({
      ok: true,
      jobId,
      results,
      capped,
      attempted,
      message,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Bulk optimization failed.";
    return json<BulkOptimizeActionData>({ ok: false, message: msg }, { status: 502 });
  }
}
