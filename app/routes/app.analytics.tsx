import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import {
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  DataTable,
  Divider,
  InlineStack,
  Page,
  Text,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { AnalyticsActivityByDayChart, AnalyticsFunnelChart } from "../components/AnalyticsCharts";
import { getAnalyticsForShop } from "../lib/app-analytics.server";
import { authenticate } from "../shopify.server";

function parseDays(raw: string | null): number {
  const n = raw ? Number.parseInt(raw, 10) : NaN;
  if (Number.isFinite(n) && n >= 1 && n <= 366) return n;
  return 30;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const days = parseDays(url.searchParams.get("days"));
  const { summary, byProduct, recent, byDay } = await getAnalyticsForShop(session.shop, days);
  return json({ days, summary, byProduct, recent, byDay });
};

export default function AnalyticsPage() {
  const { days, summary, byProduct, recent, byDay } = useLoaderData<typeof loader>();

  const periodLinks = (
    <InlineStack gap="200" wrap>
      <Button url="/app/analytics?days=7" variant={days === 7 ? "primary" : "secondary"} size="slim">
        7 days
      </Button>
      <Button url="/app/analytics?days=30" variant={days === 30 ? "primary" : "secondary"} size="slim">
        30 days
      </Button>
      <Button url="/app/analytics?days=90" variant={days === 90 ? "primary" : "secondary"} size="slim">
        90 days
      </Button>
      <Button
        url={`/app/analytics/export?days=${days}`}
        variant="secondary"
        size="slim"
        download
      >
        Export CSV
      </Button>
    </InlineStack>
  );

  const productRows = byProduct.map((p) => [
    p.numericId ? (
      <Link to={`/app/products/${p.numericId}`} style={{ textDecoration: "underline" }}>
        {p.numericId}
      </Link>
    ) : (
      p.productGid
    ),
    p.structuredGenerations,
    p.structuredGenerationErrors,
    p.structuredSaves,
    p.structuredSaveErrors,
    p.seoGenerations,
    p.seoGenerationErrors,
    p.seoSaves,
    p.seoSaveErrors,
    p.bulkAiSuccess,
    p.bulkAiErrors,
  ]);

  const recentRows = recent.map((r) => [
    r.createdAtIso.replace("T", " ").slice(0, 19),
    r.kind,
    r.productGid ? r.productGid.replace(/^gid:\/\/shopify\/Product\//, "#") : "—",
    r.language ?? "—",
    r.detail ?? "—",
  ]);

  return (
    <Page backAction={{ content: "Dashboard", url: "/app" }}>
      <TitleBar title="Analytics" />
      <BlockStack gap="500">
        <Banner tone="info" title="What this dashboard measures">
          <BlockStack gap="200">
            <Text as="p" variant="bodySm">
              Events are recorded inside this app: AI generation, saves to Shopify, and bulk runs.{" "}
              <strong>Storefront clicks, CTR, and order conversion</strong> are not tracked here — they
              would require a theme app extension, web pixel, or Shopify analytics integration.
            </Text>
            <Text as="p" variant="bodySm">
              <strong>Save after generate</strong> is an in-app funnel metric: structured description
              saves divided by successful structured generations in the selected period (not the same as
              your store&apos;s purchase conversion rate).
            </Text>
          </BlockStack>
        </Banner>

        <Card>
          <BlockStack gap="400">
            <InlineStack align="space-between" blockAlign="center" wrap>
              <Text as="h2" variant="headingMd">
                Summary (last {summary.sinceDays} days)
              </Text>
              {periodLinks}
            </InlineStack>

            <Box paddingBlockStart="200">
              <BlockStack gap="300">
                <Text as="p" variant="bodySm" tone="subdued">
                  Storefront engagement (not tracked in-app)
                </Text>
                <InlineStack gap="400" wrap>
                  <Text as="p" variant="bodyMd">
                    Clicks: —
                  </Text>
                  <Text as="p" variant="bodyMd">
                    CTR: —
                  </Text>
                  <Text as="p" variant="bodyMd">
                    Est. conversion (storefront): —
                  </Text>
                </InlineStack>
              </BlockStack>
            </Box>

            <Divider />

            <Text as="h3" variant="headingSm">
              Charts
            </Text>
            <BlockStack gap="500">
              <AnalyticsFunnelChart summary={summary} />
              <Divider />
              <Text as="h3" variant="headingSm">
                Activity by day (UTC)
              </Text>
              <AnalyticsActivityByDayChart byDay={byDay} />
            </BlockStack>

            <Divider />

            <Text as="h3" variant="headingSm">
              AI &amp; saves
            </Text>
            <BlockStack gap="200">
              <Text as="p" variant="bodySm">
                Structured: {summary.structuredGenerateOk} generations ok,{" "}
                {summary.structuredGenerateErr} errors · {summary.structuredSaveOk} saves ok,{" "}
                {summary.structuredSaveErr} errors
              </Text>
              <Text as="p" variant="bodySm">
                SEO / GEO: {summary.seoGenerateOk} generations ok, {summary.seoGenerateErr} errors ·{" "}
                {summary.seoSaveOk} saves ok, {summary.seoSaveErr} errors
              </Text>
              <Text as="p" variant="bodySm">
                Bulk AI: {summary.bulkAiOk} ok, {summary.bulkAiErr} errors
              </Text>
              <Text as="p" variant="bodyMd">
                Save after generate (structured):{" "}
                {summary.saveAfterGenerateRatePercent != null
                  ? `${summary.saveAfterGenerateRatePercent}%`
                  : "— (no generations in period)"}
              </Text>
            </BlockStack>
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              By product
            </Text>
            {byProduct.length === 0 ? (
              <Text as="p" variant="bodySm" tone="subdued">
                No per-product events yet. Open a product and use Generate (with this app) so events are
                tied to that product.
              </Text>
            ) : (
              <Box overflowX="auto" maxWidth="100%">
                <div style={{ minWidth: 720 }}>
                  <DataTable
                    columnContentTypes={[
                      "text",
                      "numeric",
                      "numeric",
                      "numeric",
                      "numeric",
                      "numeric",
                      "numeric",
                      "numeric",
                      "numeric",
                      "numeric",
                      "numeric",
                    ]}
                    headings={[
                      "Product",
                      "Gen OK",
                      "Gen err",
                      "Save OK",
                      "Save err",
                      "SEO gen",
                      "SEO gen err",
                      "SEO save",
                      "SEO save err",
                      "Bulk OK",
                      "Bulk err",
                    ]}
                    rows={productRows}
                    increasedTableDensity
                    truncate={false}
                  />
                </div>
              </Box>
            )}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Recent events
            </Text>
            {recent.length === 0 ? (
              <Text as="p" variant="bodySm" tone="subdued">
                No events in this period.
              </Text>
            ) : (
              <Box overflowX="auto" maxWidth="100%">
                <div style={{ minWidth: 560 }}>
                  <DataTable
                    columnContentTypes={["text", "text", "text", "text", "text"]}
                    headings={["Time (UTC)", "Kind", "Product", "Language", "Detail"]}
                    rows={recentRows}
                    increasedTableDensity
                    truncate={false}
                  />
                </div>
              </Box>
            )}
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
