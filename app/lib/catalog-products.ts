import { htmlToPlainPreview } from "./description-preview";

export type CatalogProductRow = {
  id: string;
  title: string;
  imageUrl: string | null;
  imageAlt: string | null;
  descriptionPreview: string;
};

type AdminGraphql = {
  graphql: (
    query: string,
    options?: { variables?: Record<string, unknown> },
  ) => Promise<Response>;
};

export async function fetchCatalogProducts(
  admin: AdminGraphql,
  first: number,
): Promise<CatalogProductRow[]> {
  const response = await admin.graphql(
    `#graphql
      query CatalogProducts($first: Int!) {
        products(first: $first, sortKey: TITLE) {
          nodes {
            id
            title
            descriptionHtml
            featuredMedia {
              ... on MediaImage {
                image {
                  url
                  altText
                }
              }
            }
          }
        }
      }`,
    { variables: { first } },
  );

  const data = await response.json();
  type GqlNode = {
    id: string;
    title: string;
    descriptionHtml: string | null;
    featuredMedia: { image?: { url?: string; altText?: string | null } | null } | null;
  };
  const nodes = data.data?.products?.nodes as GqlNode[] | undefined;

  if (!Array.isArray(nodes)) return [];

  return nodes.map((node) => ({
    id: node.id,
    title: node.title,
    imageUrl: node.featuredMedia?.image?.url ?? null,
    imageAlt: node.featuredMedia?.image?.altText ?? null,
    descriptionPreview: htmlToPlainPreview(node.descriptionHtml),
  }));
}

export function numericIdFromProductGid(gid: string): string | null {
  const m = /^gid:\/\/shopify\/Product\/(\d+)$/.exec(gid.trim());
  return m ? m[1] : null;
}
