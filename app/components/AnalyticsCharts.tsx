import { BlockStack, Box, InlineStack, Text } from "@shopify/polaris";
import type { AnalyticsDayBucket, AnalyticsSummary } from "../lib/app-analytics.server";

const COL = {
  structGen: "var(--p-color-bg-fill-success)",
  structSave: "var(--p-color-bg-fill-info)",
  seoGen: "var(--p-color-bg-fill-warning)",
  seoSave: "var(--p-color-bg-fill-caution)",
  bulk: "var(--p-color-bg-fill-secondary)",
  err: "var(--p-color-bg-fill-critical)",
} as const;

function dayTotal(d: AnalyticsDayBucket): number {
  return (
    d.structuredGenerateOk +
    d.structuredSaveOk +
    d.seoGenerateOk +
    d.seoSaveOk +
    d.bulkAiOk +
    d.errorEvents
  );
}

type Segment = { flex: number; color: string };

function segmentsForDay(d: AnalyticsDayBucket, dayTot: number): Segment[] {
  if (dayTot <= 0) return [];
  const raw: { v: number; color: string }[] = [
    { v: d.structuredGenerateOk, color: COL.structGen },
    { v: d.structuredSaveOk, color: COL.structSave },
    { v: d.seoGenerateOk, color: COL.seoGen },
    { v: d.seoSaveOk, color: COL.seoSave },
    { v: d.bulkAiOk, color: COL.bulk },
    { v: d.errorEvents, color: COL.err },
  ];
  return raw
    .filter((x) => x.v > 0)
    .map((x) => ({ flex: x.v / dayTot, color: x.color }));
}

export function AnalyticsActivityByDayChart({ byDay }: { byDay: AnalyticsDayBucket[] }) {
  const totals = byDay.map(dayTotal);
  const maxTotal = Math.max(1, ...totals);
  const hasAny = totals.some((t) => t > 0);

  if (!hasAny) {
    return (
      <Text as="p" variant="bodySm" tone="subdued">
        No events in this period yet — charts will appear after you generate or save content.
      </Text>
    );
  }

  return (
    <BlockStack gap="300">
      <Text as="p" variant="bodySm" tone="subdued">
        Each column is one UTC day. Height shows relative volume; hover segments in the legend for
        color mapping.
      </Text>
      <Box overflowX="auto" paddingBlockEnd="200">
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            gap: 2,
            minHeight: 160,
            minWidth: Math.max(320, byDay.length * 5),
            paddingBottom: 4,
          }}
        >
          {byDay.map((d) => {
            const t = dayTotal(d);
            const colPct = maxTotal > 0 ? (t / maxTotal) * 100 : 0;
            const segs = segmentsForDay(d, t);
            return (
              <div
                key={d.day}
                title={`${d.day}: ${t} events`}
                style={{
                  flex: "1 0 4px",
                  maxWidth: 12,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-end",
                  height: 120,
                }}
              >
                <div
                  style={{
                    height: `${colPct}%`,
                    minHeight: t > 0 ? 3 : 0,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "flex-end",
                  }}
                >
                  {segs.map((s, i) => (
                    <div
                      key={i}
                      style={{
                        flex: s.flex,
                        minHeight: 2,
                        background: s.color,
                        borderRadius: i === segs.length - 1 ? "2px 2px 0 0" : 0,
                      }}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Box>
      <InlineStack gap="400" wrap>
        <Text as="span" variant="bodySm">
          <span style={{ color: COL.structGen }}>■</span> Structured gen
        </Text>
        <Text as="span" variant="bodySm">
          <span style={{ color: COL.structSave }}>■</span> Structured save
        </Text>
        <Text as="span" variant="bodySm">
          <span style={{ color: COL.seoGen }}>■</span> SEO gen
        </Text>
        <Text as="span" variant="bodySm">
          <span style={{ color: COL.seoSave }}>■</span> SEO save
        </Text>
        <Text as="span" variant="bodySm">
          <span style={{ color: COL.bulk }}>■</span> Bulk
        </Text>
        <Text as="span" variant="bodySm">
          <span style={{ color: COL.err }}>■</span> Errors
        </Text>
      </InlineStack>
    </BlockStack>
  );
}

export function AnalyticsFunnelChart({ summary }: { summary: AnalyticsSummary }) {
  const gen = summary.structuredGenerateOk;
  const save = summary.structuredSaveOk;
  const maxBar = Math.max(gen, save, 1);

  return (
    <BlockStack gap="300">
      <Text as="p" variant="bodySm" tone="subdued">
        In-app funnel: structured generations vs saves (same period). Not your storefront purchase
        conversion rate.
      </Text>
      <BlockStack gap="200">
        <BlockStack gap="100">
          <InlineStack align="space-between" blockAlign="center" wrap>
            <Text as="p" variant="bodySm" fontWeight="semibold">
              Structured generations (ok)
            </Text>
            <Text as="p" variant="bodySm">
              {gen}
            </Text>
          </InlineStack>
          <Box
            background="bg-fill-tertiary"
            borderRadius="100"
            minHeight="12px"
            overflow="hidden"
          >
            <div
              style={{
                width: `${(gen / maxBar) * 100}%`,
                minWidth: gen > 0 ? 8 : 0,
                height: 12,
                background: "var(--p-color-bg-fill-success)",
                borderRadius: 6,
                transition: "width 0.2s ease",
              }}
            />
          </Box>
        </BlockStack>
        <BlockStack gap="100">
          <InlineStack align="space-between" blockAlign="center" wrap>
            <Text as="p" variant="bodySm" fontWeight="semibold">
              Structured saves (ok)
            </Text>
            <Text as="p" variant="bodySm">
              {save}
            </Text>
          </InlineStack>
          <Box
            background="bg-fill-tertiary"
            borderRadius="100"
            minHeight="12px"
            overflow="hidden"
          >
            <div
              style={{
                width: `${(save / maxBar) * 100}%`,
                minWidth: save > 0 ? 8 : 0,
                height: 12,
                background: "var(--p-color-bg-fill-info)",
                borderRadius: 6,
                transition: "width 0.2s ease",
              }}
            />
          </Box>
        </BlockStack>
        <Text as="p" variant="bodySm">
          Save after generate:{" "}
          <strong>
            {summary.saveAfterGenerateRatePercent != null
              ? `${summary.saveAfterGenerateRatePercent}%`
              : "—"}
          </strong>
        </Text>
      </BlockStack>
    </BlockStack>
  );
}
