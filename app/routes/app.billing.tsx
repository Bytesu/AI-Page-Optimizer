import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import {
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  InlineStack,
  List,
  Page,
  Text,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { planFeatures, tierLabel, type SubscriptionTier } from "../lib/subscription-plan";
import { getSubscriptionTierForShop } from "../lib/subscription.server";
import {
  createBillingPortalSession,
  createCheckoutSession,
  stripeBillingConfigured,
  syncShopBillingFromStripe,
} from "../lib/stripe-billing.server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const url = new URL(request.url);
  if (url.searchParams.get("checkout") === "success") {
    await syncShopBillingFromStripe(session.shop);
  }
  const tier = await getSubscriptionTierForShop(session.shop);
  const billingRow = await prisma.shopBilling.findUnique({ where: { shop: session.shop } });
  return json({
    tier,
    features: planFeatures(tier),
    stripeReady: stripeBillingConfigured(),
    subscriptionStatus: billingRow?.status ?? "none",
    periodEnd: billingRow?.currentPeriodEnd?.toISOString() ?? null,
    checkoutCanceled: url.searchParams.get("checkout") === "canceled",
    showDevBypassBanner:
      process.env.NODE_ENV !== "production" && process.env.SUBSCRIPTION_BYPASS === "1",
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = String(form.get("intent") || "");

  if (intent === "checkout") {
    const plan = String(form.get("plan") || "");
    if (plan !== "pro" && plan !== "advanced") {
      return json({ ok: false as const, message: "Invalid plan." }, { status: 400 });
    }
    const out = await createCheckoutSession({
      shop: session.shop,
      plan,
      customerEmail: session.email,
    });
    if ("error" in out) {
      return json({ ok: false as const, message: out.error }, { status: 400 });
    }
    return redirect(out.url);
  }

  if (intent === "portal") {
    const out = await createBillingPortalSession(session.shop);
    if ("error" in out) {
      return json({ ok: false as const, message: out.error }, { status: 400 });
    }
    return redirect(out.url);
  }

  return json({ ok: false as const, message: "Unknown action." }, { status: 400 });
};

function tierCard(title: string, tier: SubscriptionTier, current: SubscriptionTier) {
  const active = tier === current;
  return (
    <Box
      padding="400"
      background={active ? "bg-surface-success" : "bg-surface-secondary"}
      borderRadius="200"
      borderWidth="025"
      borderColor="border"
      minWidth="200px"
    >
      <BlockStack gap="200">
        <Text as="h3" variant="headingSm">
          {title}
          {active ? " (current)" : ""}
        </Text>
      </BlockStack>
    </Box>
  );
}

export default function BillingPage() {
  const {
    tier,
    features,
    stripeReady,
    subscriptionStatus,
    periodEnd,
    checkoutCanceled,
    showDevBypassBanner,
  } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const nav = useNavigation();
  const busy = nav.state !== "idle";

  const err =
    actionData && "ok" in actionData && actionData.ok === false ? actionData.message : null;

  return (
    <Page backAction={{ content: "Dashboard", url: "/app" }}>
      <TitleBar title="Billing & plans" />
      <BlockStack gap="500">
        {checkoutCanceled ? (
          <Banner tone="info" title="Checkout canceled">
            <p>No changes were made.</p>
          </Banner>
        ) : null}
        {err ? (
          <Banner tone="critical" title="Could not start billing flow">
            <p>{err}</p>
          </Banner>
        ) : null}
        {!stripeReady ? (
          <Banner tone="warning" title="Stripe is not fully configured">
            <p>
              Set <code>STRIPE_SECRET_KEY</code>, <code>STRIPE_WEBHOOK_SECRET</code>,{" "}
              <code>STRIPE_PRICE_PRO</code>, <code>STRIPE_PRICE_ADVANCED</code>, and point a Stripe
              webhook to <code>/webhooks/stripe</code>. Until then, use{" "}
              <code>SUBSCRIPTION_BYPASS=1</code> in development (see <code>.env.example</code>).
            </p>
          </Banner>
        ) : null}
        {showDevBypassBanner ? (
          <Banner tone="info" title="Development bypass">
            <p>
              <code>SUBSCRIPTION_BYPASS=1</code> — all features unlocked; tier shown as Advanced for
              UI only.
            </p>
          </Banner>
        ) : null}

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Current plan
            </Text>
            <Text as="p" variant="bodyLg">
              {tierLabel(tier)}
            </Text>
            <Text as="p" variant="bodySm" tone="subdued">
              Stripe status: {subscriptionStatus}
              {periodEnd ? ` · Renews or ends (period): ${new Date(periodEnd).toLocaleDateString()}` : ""}
            </Text>
            {stripeReady ? (
              <Form method="post">
                <input type="hidden" name="intent" value="portal" />
                <Button submit disabled={busy}>
                  Manage subscription in Stripe
                </Button>
              </Form>
            ) : null}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Plans
            </Text>
            <InlineStack gap="400" wrap blockAlign="stretch">
              {tierCard("Free", "free", tier)}
              {tierCard("Pro", "pro", tier)}
              {tierCard("Advanced", "advanced", tier)}
            </InlineStack>
            <List type="bullet">
              <List.Item>
                <strong>Free</strong> — Basic structured PDP copy (English), save to Shopify.
              </List.Item>
              <List.Item>
                <strong>Pro</strong> — 3 CRO-scored variations, SEO / GEO / AI sheets, multi-language
                output.
              </List.Item>
              <List.Item>
                <strong>Advanced</strong> — Everything in Pro plus competitor analysis, bulk product
                updates, and scheduled automation (cron).
              </List.Item>
            </List>
            {stripeReady ? (
              <InlineStack gap="300" wrap>
                <Form method="post">
                  <input type="hidden" name="intent" value="checkout" />
                  <input type="hidden" name="plan" value="pro" />
                  <Button variant="primary" submit disabled={busy || tier === "pro" || tier === "advanced"}>
                    Subscribe to Pro
                  </Button>
                </Form>
                <Form method="post">
                  <input type="hidden" name="intent" value="checkout" />
                  <input type="hidden" name="plan" value="advanced" />
                  <Button submit disabled={busy || tier === "advanced"}>
                    Subscribe to Advanced
                  </Button>
                </Form>
              </InlineStack>
            ) : null}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              Your entitlements
            </Text>
            <Text as="p" variant="bodySm" tone="subdued">
              Server-side checks enforce these even if the UI is customized.
            </Text>
            <List type="bullet">
              <List.Item>Basic structured generation: yes</List.Item>
              <List.Item>3 variations + conversion scores: {features.conversionScoring3Variations ? "yes" : "no"}</List.Item>
              <List.Item>SEO / GEO tools: {features.seoGeo ? "yes" : "no"}</List.Item>
              <List.Item>Multi-language structured copy: {features.multiLanguage ? "yes" : "no"}</List.Item>
              <List.Item>Competitor analysis: {features.competitors ? "yes" : "no"}</List.Item>
              <List.Item>Bulk optimize: {features.bulkOptimize ? "yes" : "no"}</List.Item>
              <List.Item>Automation (cron): {features.automationCron ? "yes" : "no"}</List.Item>
            </List>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
