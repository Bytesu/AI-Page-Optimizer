import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import {
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  Divider,
  InlineStack,
  Page,
  Text,
  Thumbnail,
  useBreakpoints,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { fetchCatalogProducts, numericIdFromProductGid } from "../lib/catalog-products";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const openaiConfigured = Boolean(process.env.OPENAI_API_KEY?.trim());
  const products = await fetchCatalogProducts(admin, 50);

  return json({ products, openaiConfigured });
};

export default function ProductList() {
  const { products, openaiConfigured } = useLoaderData<typeof loader>();
  const { mdDown } = useBreakpoints({ defaults: { mdDown: true } });

  return (
    <Page backAction={{ content: "Dashboard", url: "/app" }}>
      <TitleBar title="Products" />
      <BlockStack gap="600">
        {!openaiConfigured && (
          <Banner tone="warning" title="OpenAI is not configured">
            <p>
              Add <code>OPENAI_API_KEY</code> to generate content. You can still open the generator
              and edit manually.
            </p>
          </Banner>
        )}

        {products.length === 0 ? (
          <Banner tone="info" title="No products">
            <p>Add products in Shopify Admin, then refresh this page.</p>
          </Banner>
        ) : (
          <Card padding="500">
            <BlockStack gap="500">
              <BlockStack gap="200">
                <Text as="h2" variant="headingLg">
                  Product list
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  First 50 products (by title). Open the generator to create structured PDP copy.
                </Text>
              </BlockStack>
              <BlockStack gap="0">
                {products.map((p, index) => {
                  const numericId = numericIdFromProductGid(p.id);
                  const href = numericId ? `/app/products/${numericId}` : "#";
                  return (
                    <Box key={p.id}>
                      {index > 0 ? <Divider /> : null}
                      <Box paddingBlockStart={index > 0 ? "400" : "0"} paddingBlockEnd="400">
                        {mdDown ? (
                          <BlockStack gap="400">
                            <InlineStack gap="400" align="start" blockAlign="start" wrap={false}>
                              {p.imageUrl ? (
                                <Thumbnail
                                  source={p.imageUrl}
                                  alt={p.imageAlt || p.title}
                                  size="medium"
                                />
                              ) : (
                                <Box
                                  background="bg-fill-tertiary"
                                  borderRadius="200"
                                  minWidth="60px"
                                  minHeight="60px"
                                />
                              )}
                              <BlockStack gap="100">
                                <Text as="p" variant="headingSm">
                                  {p.title}
                                </Text>
                                <Text as="p" variant="bodySm" tone="subdued">
                                  {p.descriptionPreview || "No description yet."}
                                </Text>
                              </BlockStack>
                            </InlineStack>
                            <Button variant="primary" url={href} disabled={!numericId} fullWidth>
                              Generate content
                            </Button>
                          </BlockStack>
                        ) : (
                          <InlineStack align="space-between" blockAlign="center" wrap>
                            <InlineStack gap="400" align="start" blockAlign="start">
                              {p.imageUrl ? (
                                <Thumbnail
                                  source={p.imageUrl}
                                  alt={p.imageAlt || p.title}
                                  size="medium"
                                />
                              ) : (
                                <Box
                                  background="bg-fill-tertiary"
                                  borderRadius="200"
                                  minWidth="60px"
                                  minHeight="60px"
                                />
                              )}
                              <BlockStack gap="100">
                                <Text as="p" variant="headingSm">
                                  {p.title}
                                </Text>
                                <Text as="p" variant="bodySm" tone="subdued">
                                  {p.descriptionPreview || "No description yet."}
                                </Text>
                              </BlockStack>
                            </InlineStack>
                            <Button variant="primary" url={href} disabled={!numericId}>
                              Generate content
                            </Button>
                          </InlineStack>
                        )}
                      </Box>
                    </Box>
                  );
                })}
              </BlockStack>
            </BlockStack>
          </Card>
        )}
      </BlockStack>
    </Page>
  );
}
