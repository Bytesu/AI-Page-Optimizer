import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import {
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  Divider,
  InlineGrid,
  Layout,
  Page,
  Text,
  useBreakpoints,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { CompetitorAnalysisWorkbench } from "../components/CompetitorAnalysisWorkbench";
import prisma from "../db.server";
import { planFeatures } from "../lib/subscription-plan";
import { getSubscriptionTierForShop } from "../lib/subscription.server";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const tier = await getSubscriptionTierForShop(session.shop);
  const openaiConfigured = Boolean(process.env.OPENAI_API_KEY?.trim());
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const latestBulkJob = await prisma.bulkOptimizationJob.findFirst({
    where: {
      shop: session.shop,
      completedAt: { gte: weekAgo },
    },
    orderBy: { completedAt: "desc" },
  });
  const analyticsEventsWeek = await prisma.appAnalyticsEvent.count({
    where: { shop: session.shop, createdAt: { gte: weekAgo } },
  });
  const betaBanner =
    process.env.APP_BETA_BANNER?.trim() === "1" ||
    process.env.APP_BETA_BANNER?.toLowerCase() === "true";
  return json({
    openaiConfigured,
    latestBulkJob,
    analyticsEventsWeek,
    competitorsAllowed: planFeatures(tier).competitors,
    betaBanner,
  });
};

export default function Dashboard() {
  const { openaiConfigured, latestBulkJob, analyticsEventsWeek, competitorsAllowed, betaBanner } =
    useLoaderData<typeof loader>();
  const { lgUp } = useBreakpoints({ defaults: { lgUp: false } });

  return (
    <Page>
      <TitleBar title="Dashboard" />
      <BlockStack gap="500">
        {latestBulkJob?.message ? (
          <Banner
            tone={latestBulkJob.status === "failed" ? "critical" : "success"}
            title="Bulk optimization activity"
          >
            <BlockStack gap="200">
              <p>{latestBulkJob.message}</p>
              <Text as="p" variant="bodySm" tone="subdued">
                Source: {latestBulkJob.triggeredBy}
                {latestBulkJob.completedAt
                  ? ` · ${new Date(latestBulkJob.completedAt).toLocaleString()}`
                  : null}
              </Text>
              <Button url="/app/bulk-optimize">Open bulk optimize</Button>
            </BlockStack>
          </Banner>
        ) : null}

        {betaBanner ? (
          <Banner tone="info" title="Beta">
            <BlockStack gap="200">
              <Text as="p" variant="bodySm">
                You’re on an early release. Send feedback anytime — it shapes prompts and the roadmap.
              </Text>
              <Button url="/app/feedback">Open feedback</Button>
            </BlockStack>
          </Banner>
        ) : null}

        {!openaiConfigured && (
          <Banner tone="warning" title="OpenAI is not configured">
            <p>
              Set <code>OPENAI_API_KEY</code> in your environment (e.g. <code>.env</code> or Partner
              Dashboard) and restart <code>shopify app dev</code> to use AI generation.
            </p>
          </Banner>
        )}

        {lgUp ? (
          <Layout>
            <Layout.Section>
              <Card padding="500">
                <BlockStack gap="500">
                  <BlockStack gap="200">
                    <Text as="h2" variant="headingLg">
                      AI Page Optimizer
                    </Text>
                    <Text as="p" variant="bodyMd" tone="subdued">
                      Load a product, generate structured conversion copy with AI, edit, then save to
                      Shopify. Competitor analysis lives below.
                    </Text>
                  </BlockStack>
                  <InlineGrid columns={{ xs: 1, sm: 2, md: 3 }} gap="300">
                    <Button variant="primary" url="/app/products" fullWidth>
                      Load products
                    </Button>
                    <Button url="/app/bulk-optimize" fullWidth>
                      Bulk optimize
                    </Button>
                    <Button url="/app/analytics" fullWidth>
                      Analytics
                    </Button>
                    <Button url="/app/billing" fullWidth>
                      Billing
                    </Button>
                    <Button url="/app/integrations" fullWidth>
                      Integrations
                    </Button>
                    <Button url="/app/feedback" fullWidth>
                      Feedback
                    </Button>
                  </InlineGrid>
                </BlockStack>
              </Card>
            </Layout.Section>
            <Layout.Section variant="oneThird">
              <Card padding="500">
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">
                    This week
                  </Text>
                  <BlockStack gap="200">
                    <Text as="p" variant="headingLg">
                      {analyticsEventsWeek}
                    </Text>
                    <Text as="p" variant="bodySm" tone="subdued">
                      In-app AI events (generate, save, bulk). Not storefront orders.
                    </Text>
                  </BlockStack>
                  <Button url="/app/analytics" variant="primary" fullWidth>
                    View analytics
                  </Button>
                </BlockStack>
              </Card>
            </Layout.Section>
          </Layout>
        ) : (
          <Card padding="500">
            <BlockStack gap="500">
              <BlockStack gap="200">
                <Text as="h2" variant="headingLg">
                  AI Page Optimizer
                </Text>
                <Text as="p" variant="bodyMd" tone="subdued">
                  Load a product, generate structured copy, then save to Shopify.
                </Text>
              </BlockStack>
              <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">
                <Button variant="primary" url="/app/products" fullWidth>
                  Load products
                </Button>
                <Button url="/app/bulk-optimize" fullWidth>
                  Bulk optimize
                </Button>
                <Button url="/app/analytics" fullWidth>
                  Analytics
                </Button>
                <Button url="/app/billing" fullWidth>
                  Billing
                </Button>
                <Button url="/app/integrations" fullWidth>
                  Integrations
                </Button>
                <Button url="/app/feedback" fullWidth>
                  Feedback
                </Button>
              </InlineGrid>
              {analyticsEventsWeek > 0 ? (
                <Box paddingBlockStart="200" borderBlockStartWidth="025" borderColor="border">
                  <Text as="p" variant="bodySm" tone="subdued">
                    <strong>{analyticsEventsWeek}</strong> in-app AI event
                    {analyticsEventsWeek === 1 ? "" : "s"} in the last 7 days —{" "}
                    <Button variant="plain" url="/app/analytics">
                      open analytics
                    </Button>
                  </Text>
                </Box>
              ) : null}
            </BlockStack>
          </Card>
        )}

        <Divider />

        <CompetitorAnalysisWorkbench
          openaiConfigured={openaiConfigured}
          actionPath="/app/competitors"
          competitorsAllowed={competitorsAllowed}
        />
      </BlockStack>
    </Page>
  );
}
