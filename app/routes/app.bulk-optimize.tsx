import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Page } from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { BulkOptimizeWorkbench } from "../components/BulkOptimizeWorkbench";
import { handleBulkOptimizeAction } from "../lib/bulk-optimize-action.server";
import { fetchProductsWithHealth } from "../lib/bulk-products-query.server";
import { getBulkOptimizeMaxPerRun } from "../lib/bulk-optimize.server";
import { planFeatures } from "../lib/subscription-plan";
import { getSubscriptionTierForShop } from "../lib/subscription.server";
import { authenticate } from "../shopify.server";

function lowThreshold(): number {
  const n = Number(process.env.BULK_LOW_SCORE_THRESHOLD);
  if (Number.isFinite(n) && n >= 0 && n <= 100) return n;
  return 45;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const openaiConfigured = Boolean(process.env.OPENAI_API_KEY?.trim());
  const scanned = await fetchProductsWithHealth(admin);
  const tier = await getSubscriptionTierForShop(session.shop);
  return json({
    scanned,
    maxPerRun: getBulkOptimizeMaxPerRun(),
    lowScoreThreshold: lowThreshold(),
    openaiConfigured,
    bulkOptimizeAllowed: planFeatures(tier).bulkOptimize,
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  return handleBulkOptimizeAction(request, admin, session.shop);
};

export default function BulkOptimizePage() {
  const { scanned, maxPerRun, lowScoreThreshold, openaiConfigured, bulkOptimizeAllowed } =
    useLoaderData<typeof loader>();

  return (
    <Page backAction={{ content: "Dashboard", url: "/app" }}>
      <TitleBar title="Bulk optimize" />
      <BulkOptimizeWorkbench
        scanned={scanned}
        maxPerRun={maxPerRun}
        lowScoreThreshold={lowScoreThreshold}
        openaiConfigured={openaiConfigured}
        bulkOptimizeAllowed={bulkOptimizeAllowed}
      />
    </Page>
  );
}
