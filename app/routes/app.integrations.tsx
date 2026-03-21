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
  InlineStack,
  Page,
  Text,
  TextField,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import prisma from "../db.server";
import { integrationWebhookTestPing } from "../lib/integration-webhooks.server";
import { authenticate } from "../shopify.server";

function validateWebhookUrl(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  try {
    const u = new URL(t);
    if (u.protocol === "https:") return t;
    if (
      u.protocol === "http:" &&
      (u.hostname === "localhost" || u.hostname === "127.0.0.1")
    ) {
      return t;
    }
    return null;
  } catch {
    return null;
  }
}

function boolSelect(v: FormDataEntryValue | null): boolean {
  return String(v || "") === "true";
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const rows = await prisma.shopIntegrationWebhook.findMany({
    where: { shop: session.shop },
    orderBy: { createdAt: "desc" },
  });
  return json({
    webhooks: rows.map((w) => ({
      id: w.id,
      label: w.label,
      url: w.url,
      hasSecret: Boolean(w.secret?.trim()),
      enabled: w.enabled,
      notifyContentGenerated: w.notifyContentGenerated,
      notifyContentUpdated: w.notifyContentUpdated,
    })),
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = String(form.get("intent") || "");

  if (intent === "create") {
    const label = String(form.get("label") || "").trim() || "Automation";
    const urlOk = validateWebhookUrl(String(form.get("url") || ""));
    if (!urlOk) {
      return json(
        {
          ok: false as const,
          message: "Enter a valid https:// URL (or http://localhost for local testing).",
        },
        { status: 400 },
      );
    }
    const secret = String(form.get("secret") || "").trim() || null;
    await prisma.shopIntegrationWebhook.create({
      data: {
        shop: session.shop,
        label,
        url: urlOk,
        secret,
        enabled: true,
        notifyContentGenerated: true,
        notifyContentUpdated: true,
      },
    });
    return json({ ok: true as const, message: "Webhook saved. Use Test to verify Zapier or Make received it." });
  }

  if (intent === "update") {
    const id = String(form.get("id") || "");
    const existing = await prisma.shopIntegrationWebhook.findFirst({
      where: { id, shop: session.shop },
    });
    if (!existing) {
      return json({ ok: false as const, message: "Not found." }, { status: 404 });
    }
    const label = String(form.get("label") || "").trim() || "Automation";
    const urlOk = validateWebhookUrl(String(form.get("url") || ""));
    if (!urlOk) {
      return json({ ok: false as const, message: "Invalid URL." }, { status: 400 });
    }
    const clearSecret = String(form.get("clearSecret") || "") === "true";
    const newSecret = String(form.get("secret") || "").trim();
    let secret: string | null | undefined;
    if (clearSecret) secret = null;
    else if (newSecret) secret = newSecret;

    await prisma.shopIntegrationWebhook.update({
      where: { id },
      data: {
        label,
        url: urlOk,
        enabled: boolSelect(form.get("enabled")),
        notifyContentGenerated: boolSelect(form.get("notifyContentGenerated")),
        notifyContentUpdated: boolSelect(form.get("notifyContentUpdated")),
        ...(secret !== undefined ? { secret } : {}),
      },
    });
    return json({ ok: true as const, message: "Updated." });
  }

  if (intent === "delete") {
    const id = String(form.get("id") || "");
    await prisma.shopIntegrationWebhook.deleteMany({ where: { id, shop: session.shop } });
    return json({ ok: true as const, message: "Removed." });
  }

  if (intent === "test") {
    const id = String(form.get("id") || "");
    const r = await integrationWebhookTestPing(session.shop, id);
    return json({
      ok: r.ok,
      message: r.message,
      test: true as const,
    });
  }

  return json({ ok: false as const, message: "Unknown action." }, { status: 400 });
};

function BoolSelect({
  name,
  defaultValue,
  label,
}: {
  name: string;
  defaultValue: boolean;
  label: string;
}) {
  return (
    <BlockStack gap="100">
      <Text as="span" variant="bodySm" fontWeight="semibold">
        {label}
      </Text>
      <select
        name={name}
        defaultValue={defaultValue ? "true" : "false"}
        style={{ maxWidth: 200, padding: "8px", borderRadius: 6 }}
      >
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    </BlockStack>
  );
}

export default function IntegrationsPage() {
  const { webhooks } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const nav = useNavigation();
  const busy = nav.state === "submitting" || nav.state === "loading";

  return (
    <Page backAction={{ content: "Dashboard", url: "/app" }}>
      <TitleBar title="Integrations" />
      <BlockStack gap="500">
        <Banner tone="info" title="Zapier, Make, Slack, email, and social">
          <BlockStack gap="200">
            <Text as="p" variant="bodySm">
              This app sends <strong>JSON POST</strong> requests to URLs you add below (e.g.{" "}
              <strong>Webhooks by Zapier</strong> “Catch Hook”, or <strong>Make</strong> “Custom
              webhook”). Use two Zaps/scenarios if you want different automations for{" "}
              <code>content.generated</code> vs <code>content.updated</code>, and filter on the{" "}
              <code>event</code> field.
            </Text>
            <Text as="p" variant="bodySm">
              <strong>Actions</strong> (email, Slack, Discord, X/LinkedIn, etc.) run in Zapier/Make{" "}
              after the trigger — add a Gmail, Slack, Discord, or social step to your workflow. Optional
              signing secret: we send header <code>x-ai-page-optimizer-signature: v1=&lt;hmac-sha256 hex&gt;</code>{" "}
              of the raw body.
            </Text>
          </BlockStack>
        </Banner>

        {actionData?.message ? (
          <Banner
            tone={actionData.ok ? "success" : "critical"}
            title={actionData.test ? "Test delivery" : actionData.ok ? "Done" : "Error"}
          >
            <p>{actionData.message}</p>
          </Banner>
        ) : null}

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Add webhook
            </Text>
            <Text as="p" variant="bodySm" tone="subdued">
              New endpoints default to both triggers enabled. Edit after saving to narrow events.
            </Text>
            <Form method="post">
              <input type="hidden" name="intent" value="create" />
              <FormLayout>
                <TextField
                  label="Label"
                  name="label"
                  autoComplete="off"
                  placeholder="Zapier PDP flows"
                />
                <TextField
                  label="Webhook URL"
                  name="url"
                  autoComplete="off"
                  requiredIndicator
                  helpText="https://hooks.zapier.com/... or Make webhook URL"
                />
                <TextField
                  label="Signing secret (optional)"
                  name="secret"
                  type="password"
                  autoComplete="off"
                  helpText="If set, verify HMAC-SHA256 of the JSON body with this key"
                />
              </FormLayout>
              <Box paddingBlockStart="400">
                <Button submit variant="primary" disabled={busy}>
                  Save webhook
                </Button>
              </Box>
            </Form>
          </BlockStack>
        </Card>

        {webhooks.length === 0 ? (
          <Text as="p" variant="bodySm" tone="subdued">
            No webhooks yet.
          </Text>
        ) : (
          webhooks.map((w) => (
            <Card key={w.id}>
              <BlockStack gap="400">
                <InlineStack align="space-between" blockAlign="start" wrap>
                  <Text as="h2" variant="headingMd">
                    {w.label}
                  </Text>
                  <InlineStack gap="200" wrap>
                    <Form method="post">
                      <input type="hidden" name="intent" value="test" />
                      <input type="hidden" name="id" value={w.id} />
                      <Button submit disabled={busy}>
                        Test
                      </Button>
                    </Form>
                    <Form method="post">
                      <input type="hidden" name="intent" value="delete" />
                      <input type="hidden" name="id" value={w.id} />
                      <Button submit tone="critical" disabled={busy}>
                        Delete
                      </Button>
                    </Form>
                  </InlineStack>
                </InlineStack>
                <Text as="p" variant="bodySm" tone="subdued">
                  {w.url}
                </Text>
                <Form method="post">
                  <input type="hidden" name="intent" value="update" />
                  <input type="hidden" name="id" value={w.id} />
                  <BlockStack gap="400">
                    <FormLayout>
                      <TextField
                        label="Label"
                        name="label"
                        autoComplete="off"
                        defaultValue={w.label}
                      />
                      <TextField
                        label="Webhook URL"
                        name="url"
                        autoComplete="off"
                        defaultValue={w.url}
                      />
                      <TextField
                        label="New signing secret (optional)"
                        name="secret"
                        type="password"
                        autoComplete="off"
                        helpText={
                          w.hasSecret
                            ? "Leave blank to keep the current secret."
                            : "Optional HMAC secret"
                        }
                      />
                      <BoolSelect
                        name="clearSecret"
                        defaultValue={false}
                        label="Clear signing secret"
                      />
                    </FormLayout>
                    <InlineStack gap="400" wrap>
                      <BoolSelect name="enabled" defaultValue={w.enabled} label="Enabled" />
                      <BoolSelect
                        name="notifyContentGenerated"
                        defaultValue={w.notifyContentGenerated}
                        label="Notify on content generated"
                      />
                      <BoolSelect
                        name="notifyContentUpdated"
                        defaultValue={w.notifyContentUpdated}
                        label="Notify on content updated"
                      />
                    </InlineStack>
                    <Button submit disabled={busy}>
                      Save changes
                    </Button>
                  </BlockStack>
                </Form>
              </BlockStack>
            </Card>
          ))
        )}
      </BlockStack>
    </Page>
  );
}
