/** Interpret Admin GraphQL JSON body for metafieldsSet. */
export function analyzeMetafieldsSetPayload(payload: unknown): { ok: true } | { ok: false; message: string } {
  if (payload === null || typeof payload !== "object") {
    return { ok: false, message: "Invalid response from Shopify." };
  }

  const p = payload as Record<string, unknown>;
  const errors = p.errors as Array<{ message?: string }> | undefined;
  if (Array.isArray(errors) && errors.length > 0) {
    return {
      ok: false,
      message: errors.map((e) => e.message).filter(Boolean).join("; ") || "Shopify GraphQL error.",
    };
  }

  const data = p.data as Record<string, unknown> | null | undefined;
  if (data == null) {
    return { ok: false, message: "Shopify returned no data (check scopes and API version)." };
  }

  const mfs = data.metafieldsSet as
    | { userErrors?: Array<{ message?: string }> }
    | null
    | undefined;

  if (mfs == null || mfs === undefined) {
    return { ok: false, message: "Missing metafieldsSet in Shopify response." };
  }

  const ue = mfs.userErrors;
  if (Array.isArray(ue) && ue.length > 0) {
    return {
      ok: false,
      message: ue.map((e) => e.message).filter(Boolean).join("; ") || "Metafield update rejected.",
    };
  }

  return { ok: true };
}
