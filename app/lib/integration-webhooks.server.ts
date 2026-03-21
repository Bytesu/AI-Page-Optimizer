import { createHmac, randomUUID } from "node:crypto";
import prisma from "../db.server";

const WEBHOOK_VERSION = 1 as const;
const SIGNATURE_HEADER = "x-ai-page-optimizer-signature";
const DISPATCH_TIMEOUT_MS = 12_000;

export type IntegrationWebhookEventName = "content.generated" | "content.updated";

export type IntegrationWebhookPayloadData = {
  channel: "structured" | "seo";
  productGid: string | null;
  language?: string | null;
  detail?: string | null;
  variationCount?: number;
  regionCount?: number;
  structuredMode?: "basic" | "cro";
};

export type IntegrationWebhookPayload = {
  version: typeof WEBHOOK_VERSION;
  id: string;
  event: IntegrationWebhookEventName;
  occurredAt: string;
  shop: string;
  source: "ai_page_optimizer";
  data: IntegrationWebhookPayloadData;
};

function buildPayload(
  shop: string,
  event: IntegrationWebhookEventName,
  data: IntegrationWebhookPayloadData,
): IntegrationWebhookPayload {
  return {
    version: WEBHOOK_VERSION,
    id: randomUUID(),
    event,
    occurredAt: new Date().toISOString(),
    shop,
    source: "ai_page_optimizer",
    data,
  };
}

function signBody(body: string, secret: string): string {
  const h = createHmac("sha256", secret).update(body, "utf8").digest("hex");
  return `v1=${h}`;
}

async function postOne(
  url: string,
  body: string,
  secret: string | null | undefined,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "AI-Page-Optimizer-Webhook/1",
  };
  if (secret?.trim()) {
    headers[SIGNATURE_HEADER] = signBody(body, secret.trim());
  }

  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), DISPATCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body,
      signal: ac.signal,
    });
    return { ok: res.ok, status: res.status };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "fetch failed";
    return { ok: false, error: msg };
  } finally {
    clearTimeout(t);
  }
}

/**
 * Fire-and-forget: POST JSON to all matching shop webhooks (Zapier Catch Hook, Make, etc.).
 * Never throws; failures are swallowed so merchant flows stay fast.
 */
export function dispatchIntegrationWebhooks(
  shop: string,
  event: IntegrationWebhookEventName,
  data: IntegrationWebhookPayloadData,
): void {
  void (async () => {
    try {
      const rows = await prisma.shopIntegrationWebhook.findMany({
        where: {
          shop,
          enabled: true,
          ...(event === "content.generated"
            ? { notifyContentGenerated: true }
            : { notifyContentUpdated: true }),
        },
      });
      if (rows.length === 0) return;
      const payload = buildPayload(shop, event, data);
      const body = JSON.stringify(payload);
      await Promise.allSettled(rows.map((row) => postOne(row.url, body, row.secret)));
    } catch {
      /* never break generator */
    }
  })();
}

/** Awaitable test ping (same shape as real events) for the Integrations UI. */
export async function integrationWebhookTestPing(
  shop: string,
  webhookId: string,
): Promise<{ ok: boolean; message: string }> {
  const row = await prisma.shopIntegrationWebhook.findFirst({
    where: { id: webhookId, shop },
  });
  if (!row) return { ok: false, message: "Webhook not found." };
  const payload = buildPayload(shop, "content.generated", {
    channel: "structured",
    productGid: null,
    language: "en",
    detail: "test_ping",
    variationCount: 1,
    structuredMode: "basic",
  });
  const body = JSON.stringify(payload);
  const r = await postOne(row.url, body, row.secret);
  if (r.ok) return { ok: true, message: `Delivered (HTTP ${r.status ?? "?"})` };
  return {
    ok: false,
    message: r.error ?? `HTTP ${r.status ?? "error"}`,
  };
}
