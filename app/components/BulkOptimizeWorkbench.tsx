import { useCallback, useEffect, useMemo, useState } from "react";
import { useFetcher, useRevalidator } from "@remix-run/react";
import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  Checkbox,
  Divider,
  InlineStack,
  List,
  Text,
  TextField,
  useBreakpoints,
} from "@shopify/polaris";
import { useAppBridge } from "@shopify/app-bridge-react";
import type { BulkOptimizeActionData } from "../lib/bulk-optimize-action.server";
import type { ScannedProductRow } from "../lib/bulk-products-query.server";

type Props = {
  scanned: ScannedProductRow[];
  maxPerRun: number;
  lowScoreThreshold: number;
  openaiConfigured: boolean;
  bulkOptimizeAllowed: boolean;
};

function scoreTone(score: number): "success" | "attention" | "critical" {
  if (score >= 60) return "success";
  if (score >= 45) return "attention";
  return "critical";
}

export function BulkOptimizeWorkbench({
  scanned,
  maxPerRun,
  lowScoreThreshold,
  openaiConfigured,
  bulkOptimizeAllowed,
}: Props) {
  const fetcher = useFetcher<BulkOptimizeActionData>();
  const shopify = useAppBridge();
  const revalidator = useRevalidator();
  const { mdDown } = useBreakpoints({ defaults: { mdDown: true } });

  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");

  const selectedIds = useMemo(
    () => Object.keys(selected).filter((id) => selected[id]),
    [selected],
  );

  const lowCount = useMemo(() => scanned.filter((p) => p.health.isLowConverting).length, [scanned]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scanned;
    return scanned.filter((p) => p.title.toLowerCase().includes(q));
  }, [scanned, search]);

  const loading = fetcher.state === "submitting" || fetcher.state === "loading";

  useEffect(() => {
    const d = fetcher.data;
    if (d?.ok && fetcher.state === "idle") {
      shopify.toast.show(d.message);
      revalidator.revalidate();
    }
  }, [fetcher.data, fetcher.state, shopify, revalidator]);

  useEffect(() => {
    const d = fetcher.data;
    if (d && !d.ok && fetcher.state === "idle") {
      shopify.toast.show(d.message, { isError: true });
    }
  }, [fetcher.data, fetcher.state, shopify]);

  const toggle = useCallback((id: string, checked: boolean) => {
    setSelected((prev) => ({ ...prev, [id]: checked }));
  }, []);

  const selectLowOnly = useCallback(() => {
    const next: Record<string, boolean> = {};
    for (const p of scanned) {
      if (p.health.isLowConverting) next[p.id] = true;
    }
    setSelected(next);
  }, [scanned]);

  const clearSelection = useCallback(() => setSelected({}), []);

  const selectAllFiltered = useCallback(() => {
    setSelected((prev) => {
      const next = { ...prev };
      for (const p of filtered) {
        next[p.id] = true;
      }
      return next;
    });
  }, [filtered]);

  const onRunBulk = () => {
    if (selectedIds.length === 0) {
      shopify.toast.show("Select at least one product", { isError: true });
      return;
    }
    const fd = new FormData();
    fd.set("intent", "bulkOptimize");
    fd.set("productIds", JSON.stringify(selectedIds));
    fetcher.submit(fd, { method: "post" });
  };

  const lastOk = fetcher.data?.ok === true ? fetcher.data : null;

  return (
    <BlockStack gap="500">
      {!openaiConfigured ? (
        <Banner tone="warning" title="OpenAI is not configured">
          <p>Add OPENAI_API_KEY to generate descriptions in bulk.</p>
        </Banner>
      ) : null}

      {!bulkOptimizeAllowed ? (
        <Banner tone="warning" title="Advanced plan required">
          <BlockStack gap="200">
            <Text as="p" variant="bodySm">
              Bulk product updates require an active Advanced subscription.
            </Text>
            <Button url="/app/billing">View plans</Button>
          </BlockStack>
        </Banner>
      ) : null}

      <Card>
        <BlockStack gap="400">
          <Text as="h2" variant="headingMd">
            Scan results
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            Heuristic page-health score (not real conversion data): title length, description depth,
            HTML structure. Products below{" "}
            <Text as="span" fontWeight="semibold">
              {lowScoreThreshold}
            </Text>{" "}
            are flagged as low-converting. Each run updates at most{" "}
            <Text as="span" fontWeight="semibold">
              {maxPerRun}
            </Text>{" "}
            products using AI structured copy (same pipeline as single-product generator).
          </Text>
          <InlineStack gap="300" wrap>
            <Text as="p" variant="bodySm">
              Catalog scanned: <strong>{scanned.length}</strong> products · Low score:{" "}
              <strong>{lowCount}</strong>
            </Text>
          </InlineStack>
          <TextField
            label="Filter products"
            labelHidden
            placeholder="Search by product title…"
            value={search}
            onChange={setSearch}
            autoComplete="off"
            disabled={loading}
            clearButton
            onClearButtonClick={() => {
              setSearch("");
            }}
          />
          <Text as="p" variant="bodySm" tone="subdued">
            Showing {filtered.length} of {scanned.length} products
            {search.trim() ? ` matching “${search.trim()}”` : ""}.
          </Text>
          <InlineStack gap="300" wrap>
            <Button
              onClick={selectLowOnly}
              disabled={loading || lowCount === 0 || !bulkOptimizeAllowed}
            >
              Select all low scores
            </Button>
            <Button
              onClick={selectAllFiltered}
              disabled={loading || filtered.length === 0 || !bulkOptimizeAllowed}
            >
              Select all in list
            </Button>
            <Button
              onClick={clearSelection}
              disabled={loading || selectedIds.length === 0 || !bulkOptimizeAllowed}
            >
              Clear selection
            </Button>
            <Button
              variant="primary"
              onClick={onRunBulk}
              loading={loading}
              disabled={!openaiConfigured || selectedIds.length === 0 || !bulkOptimizeAllowed}
            >
              Generate &amp; update selected
            </Button>
          </InlineStack>
          <Text as="p" variant="bodySm" tone="subdued">
            Selected: {selectedIds.length}
            {selectedIds.length > maxPerRun
              ? ` — only the first ${maxPerRun} will be processed this run.`
              : null}
          </Text>

          <Divider />

          <BlockStack gap="0">
            {filtered.map((p, index) => (
              <Box key={p.id}>
                {index > 0 ? <Divider /> : null}
                <Box paddingBlockStart={index > 0 ? "300" : "0"} paddingBlockEnd="300">
                  {mdDown ? (
                    <BlockStack gap="300">
                      <Checkbox
                        label={p.title}
                        checked={Boolean(selected[p.id])}
                        onChange={(checked) => toggle(p.id, checked)}
                        disabled={loading || !bulkOptimizeAllowed}
                      />
                      {p.health.reasons.length > 0 ? (
                        <Text as="p" variant="bodySm" tone="subdued">
                          {p.health.reasons.slice(0, 3).join(" · ")}
                        </Text>
                      ) : null}
                      <InlineStack gap="200" blockAlign="center" wrap>
                        {p.health.isLowConverting ? (
                          <Badge tone="critical">Low</Badge>
                        ) : (
                          <Badge tone="success">OK</Badge>
                        )}
                        <Badge tone={scoreTone(p.health.score)}>Score {p.health.score}</Badge>
                      </InlineStack>
                    </BlockStack>
                  ) : (
                    <InlineStack align="space-between" blockAlign="start" wrap>
                      <BlockStack gap="200">
                        <Checkbox
                          label={p.title}
                          checked={Boolean(selected[p.id])}
                          onChange={(checked) => toggle(p.id, checked)}
                          disabled={loading || !bulkOptimizeAllowed}
                        />
                        {p.health.reasons.length > 0 ? (
                          <Box paddingInlineStart="600">
                            <Text as="p" variant="bodySm" tone="subdued">
                              {p.health.reasons.slice(0, 3).join(" · ")}
                            </Text>
                          </Box>
                        ) : null}
                      </BlockStack>
                      <InlineStack gap="200" blockAlign="center" wrap>
                        {p.health.isLowConverting ? (
                          <Badge tone="critical">Low</Badge>
                        ) : (
                          <Badge tone="success">OK</Badge>
                        )}
                        <Badge tone={scoreTone(p.health.score)}>Score {p.health.score}</Badge>
                      </InlineStack>
                    </InlineStack>
                  )}
                </Box>
              </Box>
            ))}
          </BlockStack>
          {filtered.length === 0 ? (
            <Text as="p" variant="bodySm" tone="subdued">
              No products match this filter. Clear search to see the full catalog.
            </Text>
          ) : null}
        </BlockStack>
      </Card>

      {lastOk ? (
        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Last run
            </Text>
            <Text as="p" variant="bodyMd">
              {lastOk.message}
            </Text>
            {lastOk.capped ? (
              <Banner tone="warning" title="Per-run limit">
                <p>
                  Extra selected products were skipped. Run again or raise BULK_OPTIMIZE_MAX_PER_RUN.
                </p>
              </Banner>
            ) : null}
            <List type="bullet">
              {lastOk.results.map((r) => (
                <List.Item key={r.productId}>
                  <Text as="span" variant="bodySm">
                    {r.title || r.productId}:{" "}
                    {r.ok ? (
                      <Text as="span" tone="success">
                        updated
                      </Text>
                    ) : (
                      <Text as="span" tone="critical">
                        {r.error || "failed"}
                      </Text>
                    )}
                  </Text>
                </List.Item>
              ))}
            </List>
          </BlockStack>
        </Card>
      ) : null}
    </BlockStack>
  );
}
