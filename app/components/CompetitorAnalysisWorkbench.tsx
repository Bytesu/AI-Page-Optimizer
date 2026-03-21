import { useEffect, useState } from "react";
import { useFetcher } from "@remix-run/react";
import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  Divider,
  FormLayout,
  InlineStack,
  List,
  Text,
  TextField,
} from "@shopify/polaris";
import { useAppBridge } from "@shopify/app-bridge-react";
import type { CompetitorActionData } from "../lib/competitor-action.server";

type Props = {
  openaiConfigured: boolean;
  /** POST target (e.g. `/app/competitors` when embedded on dashboard) */
  actionPath: string;
  competitorsAllowed: boolean;
};

function platformBadgeTone(
  p: string,
): "success" | "attention" | "info" | "new" | "warning" | "critical" {
  if (p === "shopify") return "success";
  if (p === "amazon") return "attention";
  if (p === "aliexpress") return "info";
  return "new";
}

export function CompetitorAnalysisWorkbench({
  openaiConfigured,
  actionPath,
  competitorsAllowed,
}: Props) {
  const fetcher = useFetcher<CompetitorActionData>();
  const shopify = useAppBridge();

  const [merchantTitle, setMerchantTitle] = useState("");
  const [merchantDescription, setMerchantDescription] = useState("");
  const [url1, setUrl1] = useState("");
  const [url2, setUrl2] = useState("");
  const [url3, setUrl3] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const loading = fetcher.state === "submitting" || fetcher.state === "loading";

  useEffect(() => {
    const d = fetcher.data;
    if (!d) return;
    if (d.ok) {
      setLocalError(null);
      shopify.toast.show("Competitor analysis ready");
    }
  }, [fetcher.data, shopify]);

  useEffect(() => {
    const d = fetcher.data;
    if (d && !d.ok && fetcher.state === "idle") {
      setLocalError(d.message);
      shopify.toast.show(d.message, { isError: true });
    }
  }, [fetcher.data, fetcher.state, shopify]);

  const onAnalyze = () => {
    setLocalError(null);
    if (!merchantTitle.trim()) {
      shopify.toast.show("Enter your product title", { isError: true });
      return;
    }
    if (!url1.trim() && !url2.trim() && !url3.trim()) {
      shopify.toast.show("Add at least one competitor URL", { isError: true });
      return;
    }
    const fd = new FormData();
    fd.set("intent", "analyzeCompetitors");
    fd.set("merchantTitle", merchantTitle);
    fd.set("merchantDescription", merchantDescription);
    fd.set("competitorUrl1", url1);
    fd.set("competitorUrl2", url2);
    fd.set("competitorUrl3", url3);
    fetcher.submit(fd, { method: "post", action: actionPath });
  };

  const data = fetcher.data;
  const success = data?.ok === true ? data : null;

  return (
    <BlockStack gap="500">
      {localError && !loading ? (
        <Banner tone="critical" title="Request failed" onDismiss={() => setLocalError(null)}>
          <p>{localError}</p>
        </Banner>
      ) : null}

      {!openaiConfigured ? (
        <Banner tone="warning" title="OpenAI is not configured">
          <p>
            Set <code>OPENAI_API_KEY</code> and restart <code>shopify app dev</code> to run analysis.
          </p>
        </Banner>
      ) : null}

      {!competitorsAllowed ? (
        <Banner tone="warning" title="Advanced plan required">
          <BlockStack gap="200">
            <Text as="p" variant="bodySm">
              Competitor URL analysis and bulk catalog tools are on the Advanced tier.
            </Text>
            <Button url="/app/billing">View plans</Button>
          </BlockStack>
        </Banner>
      ) : null}

      <Card>
        <BlockStack gap="400">
          <Text as="h2" variant="headingMd">
            Competitor analysis
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            Paste public product page URLs from Shopify storefronts, Amazon, or AliExpress. We fetch
            HTML server-side (with SSRF-safe rules), extract text and structured hints, then ask the
            model to summarize selling points and gaps vs your product. Some marketplaces block bots —
            results vary by URL.
          </Text>
          <FormLayout>
            <TextField
              label="Your product title"
              value={merchantTitle}
              onChange={setMerchantTitle}
              autoComplete="off"
              disabled={loading || !competitorsAllowed}
              requiredIndicator
            />
            <TextField
              label="Your product description"
              value={merchantDescription}
              onChange={setMerchantDescription}
              multiline={5}
              autoComplete="off"
              disabled={loading || !competitorsAllowed}
              helpText="Plain text — what shoppers see or your internal notes"
            />
            <TextField
              label="Competitor URL 1"
              value={url1}
              onChange={setUrl1}
              autoComplete="off"
              disabled={loading || !competitorsAllowed}
              placeholder="https://"
            />
            <TextField
              label="Competitor URL 2 (optional)"
              value={url2}
              onChange={setUrl2}
              autoComplete="off"
              disabled={loading || !competitorsAllowed}
              placeholder="https://"
            />
            <TextField
              label="Competitor URL 3 (optional)"
              value={url3}
              onChange={setUrl3}
              autoComplete="off"
              disabled={loading || !competitorsAllowed}
              placeholder="https://"
            />
          </FormLayout>
          <InlineStack gap="300">
            <Button
              variant="primary"
              onClick={onAnalyze}
              loading={loading}
              disabled={!openaiConfigured || !competitorsAllowed}
            >
              Analyze competitors
            </Button>
          </InlineStack>
        </BlockStack>
      </Card>

      {success ? (
        <Card>
          <BlockStack gap="500">
            <Text as="h2" variant="headingMd">
              Insights
            </Text>

            <BlockStack gap="200">
              <Text as="h3" variant="headingSm">
                Comparison summary
              </Text>
              <Text as="p" variant="bodyMd">
                {success.result.comparison_summary}
              </Text>
            </BlockStack>

            <Divider />

            <BlockStack gap="300">
              <Text as="h3" variant="headingSm">
                Scrape status
              </Text>
              <List type="bullet">
                {success.scrapeMeta.map((m, i) => (
                  <List.Item key={`${m.finalUrl}-${i}`}>
                    <BlockStack gap="100">
                      <InlineStack gap="200" blockAlign="center" wrap>
                        <Badge tone={platformBadgeTone(m.platform)}>{m.platform}</Badge>
                        <Text as="span" variant="bodySm">
                          {m.finalUrl}
                        </Text>
                      </InlineStack>
                      {m.warning ? (
                        <Text as="p" variant="bodySm" tone="subdued">
                          {m.warning}
                        </Text>
                      ) : null}
                    </BlockStack>
                  </List.Item>
                ))}
              </List>
            </BlockStack>

            <Divider />

            <BlockStack gap="400">
              <Text as="h3" variant="headingSm">
                Competitor highlights
              </Text>
              {success.result.competitor_highlights.map((h, idx) => (
                <Box
                  key={`${h.source_url}-${idx}`}
                  padding="400"
                  background="bg-surface-secondary"
                  borderRadius="200"
                  borderWidth="025"
                  borderColor="border"
                >
                  <BlockStack gap="300">
                    <InlineStack gap="200" blockAlign="center" wrap>
                      <Badge tone={platformBadgeTone(h.platform)}>{h.platform}</Badge>
                      <Text as="span" variant="headingSm">
                        {h.inferred_title}
                      </Text>
                    </InlineStack>
                    <Text as="p" variant="bodySm" tone="subdued">
                      {h.source_url}
                    </Text>
                    {h.tone_notes ? (
                      <Text as="p" variant="bodySm">
                        <Text as="span" fontWeight="semibold">
                          Tone:{" "}
                        </Text>
                        {h.tone_notes}
                      </Text>
                    ) : null}
                    {h.selling_points.length > 0 ? (
                      <BlockStack gap="100">
                        <Text as="p" variant="bodySm" fontWeight="semibold">
                          Selling points
                        </Text>
                        <List type="bullet">
                          {h.selling_points.map((s, j) => (
                            <List.Item key={j}>
                              <Text as="span" variant="bodySm">
                                {s}
                              </Text>
                            </List.Item>
                          ))}
                        </List>
                      </BlockStack>
                    ) : null}
                    {h.features.length > 0 ? (
                      <BlockStack gap="100">
                        <Text as="p" variant="bodySm" fontWeight="semibold">
                          Features / proof
                        </Text>
                        <List type="bullet">
                          {h.features.map((s, j) => (
                            <List.Item key={j}>
                              <Text as="span" variant="bodySm">
                                {s}
                              </Text>
                            </List.Item>
                          ))}
                        </List>
                      </BlockStack>
                    ) : null}
                  </BlockStack>
                </Box>
              ))}
            </BlockStack>

            <Divider />

            <BlockStack gap="300">
              <Text as="h3" variant="headingSm">
                Your strengths (vs competitors)
              </Text>
              {success.result.your_product_strengths.length > 0 ? (
                <List type="bullet">
                  {success.result.your_product_strengths.map((s, j) => (
                    <List.Item key={j}>
                      <Text as="span" variant="bodySm">
                        {s}
                      </Text>
                    </List.Item>
                  ))}
                </List>
              ) : (
                <Text as="p" variant="bodySm" tone="subdued">
                  None listed — try a richer description of your product.
                </Text>
              )}
            </BlockStack>

            <Divider />

            <BlockStack gap="300">
              <Text as="h3" variant="headingSm">
                Gaps vs competitors
              </Text>
              <List type="bullet">
                {success.result.gaps_vs_competitors.map((s, j) => (
                  <List.Item key={j}>
                    <Text as="span" variant="bodySm">
                      {s}
                    </Text>
                  </List.Item>
                ))}
              </List>
            </BlockStack>

            <Divider />

            <BlockStack gap="300">
              <Text as="h3" variant="headingSm">
                AI recommendations
              </Text>
              <List type="bullet">
                {success.result.recommendations.map((r, j) => (
                  <List.Item key={j}>
                    <Text as="span" variant="bodySm">
                      <Text as="span" fontWeight="semibold">
                        [{r.area}]{" "}
                      </Text>
                      {r.suggestion}
                    </Text>
                  </List.Item>
                ))}
              </List>
            </BlockStack>
          </BlockStack>
        </Card>
      ) : null}
    </BlockStack>
  );
}
