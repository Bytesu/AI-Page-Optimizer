import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Form, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import {
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  FormLayout,
  Page,
  Select,
  Text,
  TextField,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import {
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_CATEGORIES,
  parseFeedbackCategory,
} from "../lib/merchant-feedback";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const betaBanner =
    process.env.APP_BETA_BANNER?.trim() === "1" ||
    process.env.APP_BETA_BANNER?.toLowerCase() === "true";
  const externalFeedbackUrl = process.env.FEEDBACK_EXTERNAL_URL?.trim() || null;
  return json({
    shop: session.shop,
    betaBanner,
    externalFeedbackUrl,
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const { sanitizeFeedbackEmail, sanitizeFeedbackMessage, saveMerchantFeedback } = await import(
    "../lib/merchant-feedback.server",
  );
  const form = await request.formData();
  const category = parseFeedbackCategory(String(form.get("category") || ""));
  const message = sanitizeFeedbackMessage(String(form.get("message") || ""));
  const contactEmail = sanitizeFeedbackEmail(String(form.get("contactEmail") || ""));

  if (!message) {
    return json({ ok: false as const, error: "Please enter your feedback." }, { status: 400 });
  }

  try {
    await saveMerchantFeedback({
      shop: session.shop,
      category,
      message,
      contactEmail,
    });
  } catch {
    return json(
      { ok: false as const, error: "Could not save feedback. Try again in a moment." },
      { status: 500 },
    );
  }

  return json({ ok: true as const });
};

const selectOptions = FEEDBACK_CATEGORIES.map((value) => ({
  value,
  label: FEEDBACK_CATEGORY_LABELS[value],
}));

export default function FeedbackPage() {
  const { shop, betaBanner, externalFeedbackUrl } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const busy = navigation.state === "submitting";
  const exportDays = 90;

  return (
    <Page backAction={{ content: "Dashboard", url: "/app" }}>
      <TitleBar title="Feedback" />
      <BlockStack gap="600">
        {betaBanner ? (
          <Banner tone="info" title="You’re on the beta track">
            <p>
              Thanks for trying AI Page Optimizer early. Your notes here go straight into our backlog
              — especially <strong>AI quality</strong> and <strong>feature ideas</strong>.
            </p>
          </Banner>
        ) : null}

        {actionData?.ok ? (
          <Banner tone="success" title="Thanks — we received your feedback">
            <p>
              We store submissions securely for <strong>{shop}</strong>. The builder reviews them for
              prompt tweaks and roadmap priorities.
            </p>
          </Banner>
        ) : null}

        {actionData && !actionData.ok ? (
          <Banner tone="critical" title="Couldn’t save">
            <p>{actionData.error}</p>
          </Banner>
        ) : null}

        <Card padding="500">
          <BlockStack gap="400">
            <Text as="h2" variant="headingLg">
              Tell us what you think
            </Text>
            <Text as="p" variant="bodySm" tone="subdued">
              What should we fix or build next? Specific examples (product type, language, or a bad
              AI line) help us refine prompts faster than vague praise.
            </Text>

            {externalFeedbackUrl ? (
              <Banner tone="info" title="Prefer a survey?">
                <p>
                  You can also use our{" "}
                  <a href={externalFeedbackUrl} target="_blank" rel="noopener noreferrer">
                    external feedback form
                  </a>
                  .
                </p>
              </Banner>
            ) : null}

            <Form method="post">
              <BlockStack gap="400">
                <FormLayout>
                  <Select
                    label="Topic"
                    name="category"
                    options={selectOptions}
                    defaultValue="general"
                  />
                  <TextField
                    label="Your feedback"
                    name="message"
                    multiline={6}
                    autoComplete="off"
                    requiredIndicator
                    helpText="Up to 4,000 characters."
                  />
                  <TextField
                    label="Contact email (optional)"
                    name="contactEmail"
                    type="email"
                    autoComplete="email"
                    helpText="If you’re OK with us replying — we won’t use it for marketing."
                  />
                </FormLayout>
                <Button variant="primary" submit disabled={busy} loading={busy}>
                  Send feedback
                </Button>
              </BlockStack>
            </Form>
          </BlockStack>
        </Card>

        <Card padding="500">
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              How we use this
            </Text>
            <BlockStack gap="200">
              <Text as="p" variant="bodySm">
                <strong>AI prompts</strong> — Patterns in “AI quality” feedback inform updates to{" "}
                <code>app/lib/ai-copy.server.ts</code> and <code>seo-geo-ai.server.ts</code>. See{" "}
                <code>docs/PROMPT_ITERATION.md</code> in the repo.
              </Text>
              <Text as="p" variant="bodySm">
                <strong>Roadmap</strong> — Feature votes and gaps are triaged in{" "}
                <code>ROADMAP.md</code>.
              </Text>
            </BlockStack>
          </BlockStack>
        </Card>

        <Card padding="500">
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              Export feedback
            </Text>
            <Text as="p" variant="bodySm" tone="subdued">
              Download a CSV of all feedback submitted by <strong>{shop}</strong> in the last{" "}
              {exportDays} days.
            </Text>
            <Button url={`/app/feedback/export?days=${exportDays}`}>Download CSV</Button>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
