import type { ReactNode } from "react";
import { BlockStack, Box, List, Text } from "@shopify/polaris";
import type { StructuredProductContent } from "../lib/ai-copy.server";

function PreviewSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <BlockStack gap="150">
      <Text as="p" variant="headingSm" tone="subdued">
        {label}
      </Text>
      {children}
    </BlockStack>
  );
}

export function StructuredLivePreview({
  content,
  languageHint,
}: {
  content: StructuredProductContent;
  /** e.g. "Preview: Español" when different from the editor language */
  languageHint?: string;
}) {
  return (
    <BlockStack gap="300">
      <BlockStack gap="100">
        <Text as="p" variant="bodySm" tone="subdued">
          Live preview (simplified storefront layout)
        </Text>
        {languageHint ? (
          <Text as="p" variant="bodySm" fontWeight="semibold">
            {languageHint}
          </Text>
        ) : null}
      </BlockStack>
      <Box
        padding="500"
        background="bg-surface-secondary"
        borderRadius="300"
        borderWidth="025"
        borderColor="border"
        maxHeight="520px"
        overflowY="auto"
      >
        <BlockStack gap="500">
          <Text as="p" variant="headingLg">
            {content.headline.trim() || "—"}
          </Text>

          <PreviewSection label="Pain point">
            <Text as="p" variant="bodyMd">
              {content.pain_point.trim() || "—"}
            </Text>
          </PreviewSection>

          <PreviewSection label="Benefits">
            {content.benefits.length ? (
              <List type="bullet">
                {content.benefits.map((line, i) => (
                  <List.Item key={`pv-b-${i}`}>{line}</List.Item>
                ))}
              </List>
            ) : (
              <Text as="p" variant="bodySm" tone="subdued">
                —
              </Text>
            )}
          </PreviewSection>

          <PreviewSection label="Features">
            {content.features.length ? (
              <List type="bullet">
                {content.features.map((line, i) => (
                  <List.Item key={`pv-f-${i}`}>{line}</List.Item>
                ))}
              </List>
            ) : (
              <Text as="p" variant="bodySm" tone="subdued">
                —
              </Text>
            )}
          </PreviewSection>

          <PreviewSection label="Use cases">
            {content.use_cases.length ? (
              <List type="bullet">
                {content.use_cases.map((line, i) => (
                  <List.Item key={`pv-u-${i}`}>{line}</List.Item>
                ))}
              </List>
            ) : (
              <Text as="p" variant="bodySm" tone="subdued">
                —
              </Text>
            )}
          </PreviewSection>

          <PreviewSection label="Call to action">
            <Text as="p" variant="bodyMd" fontWeight="semibold">
              {content.cta.trim() || "—"}
            </Text>
          </PreviewSection>
        </BlockStack>
      </Box>
    </BlockStack>
  );
}
