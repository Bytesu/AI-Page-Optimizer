import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { BlockStack, Box, Page, Text } from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { ProductGeneratorWorkbench } from "../components/ProductGeneratorWorkbench";
import { handleGeneratorAction } from "../lib/generator-action.server";
import { detectMerchantOutputLanguage } from "../lib/merchant-locale.server";
import { OUTPUT_LANG_OPTIONS, type OutputLang } from "../lib/output-languages";
import { planFeatures, type PlanFeatures } from "../lib/subscription-plan";
import { getSubscriptionTierForShop } from "../lib/subscription.server";
import { authenticate } from "../shopify.server";

type LoaderData = {
  openaiConfigured: boolean;
  defaultOutputLanguage: OutputLang;
  detectedLanguageLabel: string;
  planFeatures: PlanFeatures;
  product: {
    gid: string;
    numericId: string;
    title: string;
    descriptionHtml: string;
    imageUrl: string | null;
    imageAlt: string | null;
    seoTitle: string;
    seoDescription: string;
    savedSeoGeoBundleJson: string | null;
  };
};

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const subTier = await getSubscriptionTierForShop(session.shop);
  const pf = planFeatures(subTier);
  const defaultOutputLanguage = await detectMerchantOutputLanguage(request, admin);
  const detectedLanguageLabel =
    OUTPUT_LANG_OPTIONS.find((o) => o.value === defaultOutputLanguage)?.label ??
    defaultOutputLanguage;
  const raw = params.productId?.trim() ?? "";
  if (!/^\d+$/.test(raw)) {
    throw new Response("Invalid product", { status: 404 });
  }

  const gid = `gid://shopify/Product/${raw}`;
  const response = await admin.graphql(
    `#graphql
      query ProductForGenerator($id: ID!) {
        product(id: $id) {
          id
          title
          descriptionHtml
          seo {
            title
            description
          }
          metafield(namespace: "ai_page_optimizer", key: "seo_geo_bundle") {
            value
          }
          featuredMedia {
            ... on MediaImage {
              image {
                url
                altText
              }
            }
          }
        }
      }`,
    { variables: { id: gid } },
  );

  const payload = await response.json();
  const node = payload.data?.product as
    | {
        id: string;
        title: string;
        descriptionHtml: string | null;
        seo: { title?: string | null; description?: string | null } | null;
        metafield: { value?: string | null } | null;
        featuredMedia: { image?: { url?: string; altText?: string | null } | null } | null;
      }
    | null
    | undefined;

  if (!node?.id) {
    throw new Response("Product not found", { status: 404 });
  }

  const openaiConfigured = Boolean(process.env.OPENAI_API_KEY?.trim());

  return json<LoaderData>({
    openaiConfigured,
    defaultOutputLanguage,
    detectedLanguageLabel,
    planFeatures: pf,
    product: {
      gid: node.id,
      numericId: raw,
      title: node.title,
      descriptionHtml: node.descriptionHtml ?? "",
      imageUrl: node.featuredMedia?.image?.url ?? null,
      imageAlt: node.featuredMedia?.image?.altText ?? null,
      seoTitle: node.seo?.title?.trim() ?? "",
      seoDescription: node.seo?.description?.trim() ?? "",
      savedSeoGeoBundleJson: node.metafield?.value?.trim() || null,
    },
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  return handleGeneratorAction(request, admin, session.shop);
};

export default function ProductGeneratorPage() {
  const {
    openaiConfigured,
    product,
    defaultOutputLanguage,
    detectedLanguageLabel,
    planFeatures: pf,
  } = useLoaderData<typeof loader>();

  return (
    <Page backAction={{ content: "Products", url: "/app/products" }}>
      <TitleBar title="Generator" />
      <BlockStack gap="500">
        <Box paddingBlockEnd="200" maxWidth="100%">
          <Text as="p" variant="bodySm" tone="subdued" breakWord>
            <strong>{product.title}</strong> — structured copy &amp; SEO; changes apply to this product
            only.
          </Text>
        </Box>
        <ProductGeneratorWorkbench
        productGid={product.gid}
        numericProductId={product.numericId}
        openaiConfigured={openaiConfigured}
        planFeatures={pf}
        defaultOutputLanguage={defaultOutputLanguage}
        detectedLanguageLabel={detectedLanguageLabel}
        productTitle={product.title}
        productDescriptionHtml={product.descriptionHtml}
        imageUrl={product.imageUrl}
        imageAlt={product.imageAlt}
        productSeoTitle={product.seoTitle}
        productSeoDescription={product.seoDescription}
        savedSeoGeoBundleJson={product.savedSeoGeoBundleJson}
        />
      </BlockStack>
    </Page>
  );
}
