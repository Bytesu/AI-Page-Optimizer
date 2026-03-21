import { describe, it, expect } from "vitest";
import { analyzeProductUpdatePayload } from "../app/lib/shopify-admin-response";

describe("analyzeProductUpdatePayload", () => {
  it("accepts valid productUpdate", () => {
    const r = analyzeProductUpdatePayload({
      data: {
        productUpdate: {
          userErrors: [],
          product: { id: "gid://shopify/Product/1" },
        },
      },
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.productId).toBe("gid://shopify/Product/1");
  });

  it("surfaces userErrors", () => {
    const r = analyzeProductUpdatePayload({
      data: {
        productUpdate: {
          userErrors: [{ message: "Title too long" }],
          product: null,
        },
      },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain("Title too long");
  });
});
