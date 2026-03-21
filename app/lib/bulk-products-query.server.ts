import { computeProductPageHealth, type PageHealthResult } from "./product-page-health.server";

type AdminGraphql = {
  graphql: (
    query: string,
    options?: { variables?: Record<string, unknown> },
  ) => Promise<Response>;
};

export type ScannedProductRow = {
  id: string;
  title: string;
  descriptionHtml: string;
  health: PageHealthResult;
};

function maxScanLimit(): number {
  const n = Number(process.env.BULK_SCAN_MAX_PRODUCTS);
  if (Number.isFinite(n) && n >= 10 && n <= 2000) return Math.floor(n);
  return 300;
}

/**
 * Walks Admin API product connection until exhausted or maxScanLimit reached.
 */
export async function fetchProductsWithHealth(admin: AdminGraphql): Promise<ScannedProductRow[]> {
  const cap = maxScanLimit();
  const out: ScannedProductRow[] = [];
  let cursor: string | null = null;

  while (out.length < cap) {
    const first = Math.min(50, cap - out.length);
    const response = await admin.graphql(
      `#graphql
        query BulkScanProducts($first: Int!, $after: String) {
          products(first: $first, after: $after, sortKey: UPDATED_AT, reverse: true) {
            pageInfo {
              hasNextPage
              endCursor
            }
            nodes {
              id
              title
              descriptionHtml
            }
          }
        }`,
      { variables: { first, after: cursor } },
    );

    const payload = await response.json();
    const errors = payload.errors as Array<{ message?: string }> | undefined;
    if (Array.isArray(errors) && errors.length > 0) {
      throw new Error(errors.map((e) => e.message).join("; ") || "Products query failed.");
    }

    type Node = { id: string; title: string; descriptionHtml: string | null };
    const conn = payload.data?.products as
      | { pageInfo?: { hasNextPage?: boolean; endCursor?: string | null }; nodes?: Node[] }
      | undefined;

    const nodes = Array.isArray(conn?.nodes) ? conn!.nodes! : [];
    for (const node of nodes) {
      const descriptionHtml = node.descriptionHtml ?? "";
      const health = computeProductPageHealth({
        title: node.title,
        descriptionHtml,
      });
      out.push({
        id: node.id,
        title: node.title,
        descriptionHtml,
        health,
      });
    }

    const hasNext = Boolean(conn?.pageInfo?.hasNextPage);
    const endCursor = conn?.pageInfo?.endCursor;
    if (!hasNext || !endCursor || nodes.length === 0) break;
    cursor = endCursor;
  }

  return out;
}
