import { BlockStack, Box, Divider, InlineStack, Text } from "@shopify/polaris";
import type { FeedbackStats, FeedbackTrendBucket } from "../lib/variation-feedback.server";

interface FeedbackTrendChartProps {
  stats: FeedbackStats;
  trend: FeedbackTrendBucket[];
}

/**
 * Displays merchant feedback visualization with:
 * - Pie chart distribution of good/ok/bad ratings
 * - Trend chart showing feedback volume over time
 * - Quality score and insights
 */
export function FeedbackTrendChart({ stats, trend }: FeedbackTrendChartProps) {
  if (stats.totalResponses === 0) {
    return (
      <BlockStack gap="200">
        <Text as="h3" variant="headingSm">
          Content quality feedback
        </Text>
        <Text as="p" variant="bodySm" tone="subdued">
          No feedback responses yet. Merchants who use generated content will be asked to rate
          whether it worked for them.
        </Text>
      </BlockStack>
    );
  }

  // Calculate pie chart dimensions
  const maxDim = 120;
  const centerX = maxDim / 2;
  const centerY = maxDim / 2;
  const radius = 45;

  const goodAngle = (stats.goodCount / stats.totalResponses) * 360;
  const okAngle = (stats.okCount / stats.totalResponses) * 360;

  // Helper to convert polar to cartesian
  const polarToCartesian = (angle: number, r: number) => {
    const rad = ((angle - 90) * Math.PI) / 180;
    return {
      x: centerX + r * Math.cos(rad),
      y: centerY + r * Math.sin(rad),
    };
  };

  // Pie slices
  const goodEnd = polarToCartesian(goodAngle, radius);
  const okEnd = polarToCartesian(goodAngle + okAngle, radius);

  const goodPath = `M ${centerX} ${centerY} L ${centerX + radius} ${centerY} A ${radius} ${radius} 0 ${goodAngle > 180 ? 1 : 0} 1 ${goodEnd.x} ${goodEnd.y} Z`;
  const okPath = `M ${centerX} ${centerY} L ${goodEnd.x} ${goodEnd.y} A ${radius} ${radius} 0 ${okAngle > 180 ? 1 : 0} 1 ${okEnd.x} ${okEnd.y} Z`;
  const badPath = `M ${centerX} ${centerY} L ${okEnd.x} ${okEnd.y} A ${radius} ${radius} 0 ${360 - goodAngle - okAngle > 180 ? 1 : 0} 1 ${centerX + radius} ${centerY} Z`;

  // Trend chart dimensions
  const trendHeight = 100;
  const trendWidth = Math.max(300, trend.length * 12);

  return (
    <BlockStack gap="300">
      <InlineStack align="space-between" blockAlign="start" wrap>
        <div>
          <Text as="h3" variant="headingSm">
            Content quality feedback
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            Merchant ratings on generated variations
          </Text>
        </div>
      </InlineStack>

      {/* Main metrics row */}
      <InlineStack gap="400" blockAlign="start" wrap>
        {/* Distribution Pie */}
        <Box minWidth="180px">
          <svg width={maxDim} height={maxDim} viewBox={`0 0 ${maxDim} ${maxDim}`}>
            <path d={goodPath} fill="var(--p-color-bg-fill-success)" />
            <path d={okPath} fill="var(--p-color-bg-fill-info)" />
            <path d={badPath} fill="var(--p-color-bg-fill-caution)" />
            <circle cx={centerX} cy={centerY} r={20} fill="white" />
            <text
              x={centerX}
              y={centerY - 4}
              textAnchor="middle"
              fontSize="14"
              fontWeight="bold"
            >
              {stats.totalResponses}
            </text>
            <text
              x={centerX}
              y={centerY + 12}
              textAnchor="middle"
              fontSize="10"
              fill="#666"
            >
              responses
            </text>
          </svg>
        </Box>

        {/* Stats legend */}
        <BlockStack gap="200">
          <InlineStack gap="200" blockAlign="center" wrap>
            <Box>
              <InlineStack gap="100" blockAlign="center">
                <div
                  style={{
                    width: 12,
                    height: 12,
                    background: "var(--p-color-bg-fill-success)",
                    borderRadius: 2,
                  }}
                />
                <Text as="p" variant="bodySm">
                  Good
                </Text>
              </InlineStack>
              <Text as="p" variant="bodyMd" fontWeight="bold">
                {stats.goodPercentage}%
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                {stats.goodCount}
              </Text>
            </Box>
            <Box>
              <InlineStack gap="100" blockAlign="center">
                <div
                  style={{
                    width: 12,
                    height: 12,
                    background: "var(--p-color-bg-fill-info)",
                    borderRadius: 2,
                  }}
                />
                <Text as="p" variant="bodySm">
                  OK
                </Text>
              </InlineStack>
              <Text as="p" variant="bodyMd" fontWeight="bold">
                {Math.round((stats.okCount / stats.totalResponses) * 100)}%
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                {stats.okCount}
              </Text>
            </Box>
            <Box>
              <InlineStack gap="100" blockAlign="center">
                <div
                  style={{
                    width: 12,
                    height: 12,
                    background: "var(--p-color-bg-fill-caution)",
                    borderRadius: 2,
                  }}
                />
                <Text as="p" variant="bodySm">
                  Bad
                </Text>
              </InlineStack>
              <Text as="p" variant="bodyMd" fontWeight="bold">
                {Math.round((stats.badCount / stats.totalResponses) * 100)}%
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                {stats.badCount}
              </Text>
            </Box>
          </InlineStack>

          {/* Quality score */}
          <Divider />
          <InlineStack align="space-between">
            <Text as="p" variant="bodySm" tone="subdued">
              Avg quality score
            </Text>
            <Text as="p" variant="bodyMd" fontWeight="bold">
              {stats.avgScoreNum.toFixed(2)} / 2.00
            </Text>
          </InlineStack>
        </BlockStack>
      </InlineStack>

      {/* Trend chart */}
      {trend.length > 1 ? (
        <>
          <Divider />
          <BlockStack gap="200">
            <Text as="p" variant="bodySm" fontWeight="semibold">
              Feedback trend
            </Text>
            <Box overflowX="hidden">
              <div style={{ minWidth: "100%", overflowX: "auto" }}>
                <svg width={trendWidth} height={trendHeight} style={{ minWidth: "100%" }}>
                  {/* Grid lines */}
                  <line
                    x1="0"
                    y1={trendHeight * 0.25}
                    x2={trendWidth}
                    y2={trendHeight * 0.25}
                    stroke="#e1e4e8"
                    strokeWidth="1"
                  />
                  <line
                    x1="0"
                    y1={trendHeight * 0.5}
                    x2={trendWidth}
                    y2={trendHeight * 0.5}
                    stroke="#e1e4e8"
                    strokeWidth="1"
                  />
                  <line
                    x1="0"
                    y1={trendHeight * 0.75}
                    x2={trendWidth}
                    y2={trendHeight * 0.75}
                    stroke="#e1e4e8"
                    strokeWidth="1"
                  />

                  {/* Stacked bars */}
                  {trend.map((bucket, idx) => {
                    const barWidth = Math.max(2, (trendWidth / trend.length) * 0.8);
                    const barGap = (trendWidth / trend.length) * 0.2;
                    const x = idx * (trendWidth / trend.length) + barGap / 2;

                    const total = bucket.totalCount;
                    if (total === 0) return null;

                    const goodHeight = (bucket.goodCount / total) * trendHeight * 0.8;
                    const okHeight = (bucket.okCount / total) * trendHeight * 0.8;
                    const badHeight = (bucket.badCount / total) * trendHeight * 0.8;

                    return (
                      <g key={bucket.day}>
                        {/* Good */}
                        <rect
                          x={x}
                          y={trendHeight - goodHeight}
                          width={barWidth}
                          height={goodHeight}
                          fill="var(--p-color-bg-fill-success)"
                        />
                        {/* OK */}
                        <rect
                          x={x}
                          y={trendHeight - goodHeight - okHeight}
                          width={barWidth}
                          height={okHeight}
                          fill="var(--p-color-bg-fill-info)"
                        />
                        {/* Bad */}
                        <rect
                          x={x}
                          y={trendHeight - goodHeight - okHeight - badHeight}
                          width={barWidth}
                          height={badHeight}
                          fill="var(--p-color-bg-fill-caution)"
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>
            </Box>
          </BlockStack>
        </>
      ) : null}

      {/* Quality insights */}
      <Divider />
      <Box paddingBlockStart="100">
        <BlockStack gap="100">
          <Text as="p" variant="bodySm" fontWeight="semibold">
            Quality insights
          </Text>
          <Text as="p" variant="bodySm">
            {stats.goodPercentage >= 70
              ? "✓ High satisfaction: Your AI-generated content is well-received"
              : stats.goodPercentage >= 50
                ? "📈 Good performance: Most merchants find value in generated content"
                : "⚠️  Low satisfaction: Consider refining your AI prompts or content strategy"}
          </Text>
        </BlockStack>
      </Box>
    </BlockStack>
  );
}
