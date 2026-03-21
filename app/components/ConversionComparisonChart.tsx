import { BlockStack, Box, InlineStack, Text } from "@shopify/polaris";
import type { AnalyticsSummary } from "../lib/app-analytics.server";

interface ConversionComparisonChartProps {
  summary: AnalyticsSummary;
}

/**
 * Displays "Save after generate" conversion rate with visual indicators
 * Shows key ROI metrics: generation count, save count, conversion rate
 */
export function ConversionComparisonChart({ summary }: ConversionComparisonChartProps) {
  const gen = summary.structuredGenerateOk;
  const save = summary.structuredSaveOk;
  const conversionRate = summary.saveAfterGenerateRatePercent ?? 0;
  const maxBar = Math.max(gen, save, 1);

  return (
    <BlockStack gap="400">
      <Box paddingBlockStart="100">
        <BlockStack gap="300">
          {/* Header with key metric */}
          <InlineStack align="space-between" blockAlign="center" wrap>
            <div>
              <Text as="h3" variant="headingSm">
                Save after generate (conversion rate)
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                In-app funnel: generated content → merchant saves
              </Text>
            </div>
            <Box background="bg-fill-secondary" borderRadius="100" padding="200" minWidth="100px">
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: "24px", fontWeight: "bold" }}>
                  {conversionRate.toFixed(1)}%
                </div>
                <Text as="p" variant="bodySm" tone="subdued">
                  conversion
                </Text>
              </div>
            </Box>
          </InlineStack>

          {/* Funnel visualization */}
          <BlockStack gap="200">
            {/* Generation bar */}
            <BlockStack gap="100">
              <InlineStack align="space-between" blockAlign="center">
                <Text as="p" variant="bodySm" fontWeight="semibold">
                  Generated
                </Text>
                <Text as="p" variant="bodySm">
                  {gen}
                </Text>
              </InlineStack>
              <Box
                background="bg-fill-tertiary"
                borderRadius="100"
                minHeight="16px"
              >
                <div
                  style={{
                    width: `${(gen / maxBar) * 100}%`,
                    minWidth: gen > 0 ? 8 : 0,
                    height: 16,
                    background: "var(--p-color-bg-fill-success)",
                    borderRadius: 8,
                    transition: "width 0.3s ease",
                  }}
                />
              </Box>
            </BlockStack>

            {/* Save bar */}
            <BlockStack gap="100">
              <InlineStack align="space-between" blockAlign="center">
                <Text as="p" variant="bodySm" fontWeight="semibold">
                  Saved by merchant
                </Text>
                <Text as="p" variant="bodySm">
                  {save}
                </Text>
              </InlineStack>
              <Box
                background="bg-fill-tertiary"
                borderRadius="100"
                minHeight="16px"
              >
                <div
                  style={{
                    width: `${(save / maxBar) * 100}%`,
                    minWidth: save > 0 ? 8 : 0,
                    height: 16,
                    background: "var(--p-color-bg-fill-info)",
                    borderRadius: 8,
                    transition: "width 0.3s ease",
                  }}
                />
              </Box>
            </BlockStack>
          </BlockStack>

          {/* Insights footer */}
          <Box paddingBlockStart="200">
            <InlineStack gap="400" wrap>
              {gen > 0 ? (
                <>
                  <Box>
                    <Text as="p" variant="bodySm" tone="subdued">
                      Conversion target
                    </Text>
                    <Text as="p" variant="bodyMd" fontWeight="bold">
                      {conversionRate >= 30 ? "✓ On track" : "↑ Below target (30%)"}
                    </Text>
                  </Box>
                  <Box>
                    <Text as="p" variant="bodySm" tone="subdued">
                      ROI indicator
                    </Text>
                    <Text as="p" variant="bodyMd">
                      {conversionRate < 20
                        ? "🔧 Needs prompt tuning"
                        : conversionRate < 40
                          ? "📈 Good momentum"
                          : "🚀 Excellent performance"}
                    </Text>
                  </Box>
                </>
              ) : (
                <Text as="p" variant="bodySm" tone="subdued">
                  No generations yet. Start generating content to see conversion metrics.
                </Text>
              )}
            </InlineStack>
          </Box>
        </BlockStack>
      </Box>
    </BlockStack>
  );
}
