import { BlockStack, Box, DataTable, Divider, InlineStack, Text } from "@shopify/polaris";
import { Link } from "@remix-run/react";
import type { ProductPerformanceRank } from "../lib/app-analytics.server";

interface VariationRankingCardProps {
  topProducts: ProductPerformanceRank[];
  days: number;
}

/**
 * Displays top performing products ranked by conversion rate
 * Highlights high-performing variations with visual indicators
 */
export function VariationRankingCard({ topProducts, days }: VariationRankingCardProps) {
  if (topProducts.length === 0) {
    return (
      <BlockStack gap="200">
        <Text as="h3" variant="headingSm">
          Top performing variations
        </Text>
        <Text as="p" variant="bodySm" tone="subdued">
          Products with the highest save conversion will appear here. Generate and save content
          across multiple products to see rankings.
        </Text>
      </BlockStack>
    );
  }

  const rows = topProducts.map((p) => [
    p.rank,
    p.numericId ? (
      <Link to={`/app/products/${p.numericId}`} style={{ textDecoration: "underline" }}>
        {p.numericId}
      </Link>
    ) : (
      p.productGid.replace(/^gid:\/\/shopify\/Product\//, "#")
    ),
    p.structuredGenerations,
    p.structuredSaves,
    p.structuredConversionRate !== null ? `${p.structuredConversionRate}%` : "—",
    p.structuredConversionRate && p.structuredConversionRate >= 40
      ? "🏆 Excellent"
      : p.structuredConversionRate && p.structuredConversionRate >= 25
        ? "✓ Good"
        : "↑ Fair",
  ]);

  return (
    <BlockStack gap="300">
      <InlineStack align="space-between" blockAlign="start" wrap>
        <div>
          <Text as="h3" variant="headingSm">
            Top performing variations
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            Products ranked by conversion rate (saves/generations)
          </Text>
        </div>
        <Box background="bg-fill-secondary" borderRadius="100" padding="100" minWidth="60px">
          <div style={{ textAlign: "center" }}>
            <div style={{ fontWeight: "bold" }}>{topProducts.length} top</div>
          </div>
        </Box>
      </InlineStack>

      <Box overflowX="hidden" maxWidth="100%">
        <div style={{ minWidth: 600, overflowX: "auto" }}>
          <DataTable
            columnContentTypes={["numeric", "text", "numeric", "numeric", "numeric", "text"]}
            headings={["Rank", "Product", "Gen", "Saved", "Rate", "Status"]}
            rows={rows}
            increasedTableDensity
            truncate={false}
          />
        </div>
      </Box>

      {/* Performance insights */}
      <Divider />
      <Box paddingBlockStart="100">
        <BlockStack gap="200">
          <Text as="p" variant="bodySm" fontWeight="semibold">
            💡 Insights
          </Text>
          <ul
            style={{
              marginTop: 0,
              marginBottom: 0,
              paddingLeft: 16,
              fontSize: "12px",
              lineHeight: 1.6,
            }}
          >
            <li>
              <strong>High performers:</strong> Products with 40%+ conversion rate validate your AI
              prompts
            </li>
            <li>
              <strong>A/B learning:</strong> Compare prompts across high and low performers to
              identify what works
            </li>
            <li>
              <strong>Scaling ready:</strong> Test bulk optimization on your top-performing
              products first
            </li>
          </ul>
        </BlockStack>
      </Box>
    </BlockStack>
  );
}
