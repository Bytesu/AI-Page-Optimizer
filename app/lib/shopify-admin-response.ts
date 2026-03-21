import { logWarn } from "./app-log.server";

export type ShopifyAdminContext = {
  shop?: string;
  operation?: string;
};

function fail(
  message: string,
  ctx?: ShopifyAdminContext,
): { ok: false; message: string } {
  if (ctx?.shop || ctx?.operation) {
    logWarn("shopify.admin.graphql", message, {
      shop: ctx.shop,
      operation: ctx.operation,
    });
  }
  return { ok: false, message };
}

/** Interpret Admin GraphQL JSON body for productUpdate (errors + userErrors + product). */
export function analyzeProductUpdatePayload(
  payload: unknown,
  ctx?: ShopifyAdminContext,
):
  | { ok: true; productId: string }
  | { ok: false; message: string } {
  if (payload === null || typeof payload !== "object") {
    return fail("Invalid response from Shopify.", ctx);
  }

  const p = payload as Record<string, unknown>;
  const errors = p.errors as Array<{ message?: string }> | undefined;
  if (Array.isArray(errors) && errors.length > 0) {
    return fail(
      errors.map((e) => e.message).filter(Boolean).join("; ") || "Shopify GraphQL error.",
      ctx,
    );
  }

  const data = p.data as Record<string, unknown> | null | undefined;
  if (data == null) {
    return fail("Shopify returned no data (check scopes and API version).", ctx);
  }

  const pu = data.productUpdate as
    | {
        userErrors?: Array<{ message?: string }>;
        product?: { id?: string };
      }
    | null
    | undefined;

  if (pu === null || pu === undefined) {
    return fail("Missing productUpdate in Shopify response.", ctx);
  }

  const ue = pu.userErrors;
  if (Array.isArray(ue) && ue.length > 0) {
    return fail(
      ue.map((e) => e.message).filter(Boolean).join("; ") || "Product update rejected.",
      ctx,
    );
  }

  const id = pu.product?.id;
  if (!id) {
    return fail("Shopify did not return an updated product.", ctx);
  }

  return { ok: true, productId: id };
}
