import { json } from "@remix-run/node";
import type { ActionFunction } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

/**
 * POST /api/recommendation-feedback
 *
 * Records user effectiveness feedback on AI-generated variations.
 * Used to iteratively improve recommendations.
 *
 * Form data:
 * - productGid: string (Shopify product ID)
 * - variationIndex: number (0, 1, or 2)
 * - effectiveness: "good" | "bad" (whether this variation worked)
 * - language?: string (output language, default "en")
 * - notes?: string (optional merchant notes)
 */
export const action: ActionFunction = async ({ request }) => {
  if (request.method !== "POST") {
    return json({ ok: false, message: "Method not allowed" }, { status: 405 });
  }

  let shop: string;
  try {
    const { session } = await authenticate.admin(request);
    shop = session.shop;
  } catch {
    return json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const form = await request.formData();
  const productGid = String(form.get("productGid") || "").trim();
  const variationIndex = String(form.get("variationIndex") || "").trim();
  const effectiveness = String(form.get("effectiveness") || "").trim();
  const language = String(form.get("language") || "en").trim();
  const notes = String(form.get("notes") || "").trim() || undefined;

  // Validate inputs
  if (!productGid || !variationIndex || !effectiveness) {
    return json(
      {
        ok: false,
        message: "Missing required fields: productGid, variationIndex, effectiveness",
      },
      { status: 400 },
    );
  }

  if (!/^\d+$/.test(variationIndex)) {
    return json(
      { ok: false, message: "variationIndex must be a valid number" },
      { status: 400 },
    );
  }

  if (!["good", "bad"].includes(effectiveness)) {
    return json(
      { ok: false, message: "effectiveness must be 'good' or 'bad'" },
      { status: 400 },
    );
  }

  try {
    // Find the VariationFeedback record for this variation
    const varIndex = parseInt(variationIndex, 10);
    const feedback = await prisma.variationFeedback.findFirst({
      where: {
        shop,
        productGid,
        outputLanguage: language,
        variationIndex: varIndex,
      },
      orderBy: { createdAt: "desc" },
      take: 1,
    });

    if (!feedback) {
      // Create a new feedback record if it doesn't exist
      await prisma.variationFeedback.create({
        data: {
          shop,
          productGid,
          outputLanguage: language,
          variationIndex: varIndex,
          rating: effectiveness === "good" ? "good" : "bad",
          comment: notes,
          respondedAt: new Date(),
        },
      });
    } else {
      // Update existing feedback record
      await prisma.variationFeedback.update({
        where: { id: feedback.id },
        data: {
          rating: effectiveness === "good" ? "good" : "bad",
          comment: notes,
          respondedAt: new Date(),
        },
      });
    }

    return json({
      ok: true,
      message: "Recommendation feedback recorded",
    });
  } catch (error) {
    console.error("Error recording recommendation feedback:", error);
    return json(
      {
        ok: false,
        message: `Failed to record feedback: ${error instanceof Error ? error.message : "unknown error"}`,
      },
      { status: 500 },
    );
  }
};
