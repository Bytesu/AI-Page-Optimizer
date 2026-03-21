import { json } from "@remix-run/node";
import type { ActionFunction } from "@remix-run/node";
import { recordFeedback } from "../lib/variation-feedback.server";
import prisma from "../db.server";

/**
 * POST /api/variation-feedback
 * 
 * Accepts user feedback on generated content variations.
 * 
 * Form data:
 * - feedbackId: string (from VariationFeedback.id)
 * - rating: "bad" | "ok" | "good"
 * - comment?: string (optional user comment)
 */
export const action: ActionFunction = async ({ request }) => {
  if (request.method !== "POST") {
    return json({ ok: false, message: "Method not allowed" }, { status: 405 });
  }

  const form = await request.formData();
  const feedbackId = String(form.get("feedbackId") || "").trim();
  const rating = String(form.get("rating") || "").trim();
  const comment = String(form.get("comment") || "").trim() || undefined;

  if (!feedbackId || !["bad", "ok", "good"].includes(rating)) {
    return json(
      {
        ok: false,
        message: "Missing or invalid feedbackId or rating.",
      },
      { status: 400 },
    );
  }

  // Verify the feedback record exists
  const existing = await prisma.variationFeedback.findUnique({
    where: { id: feedbackId },
  });

  if (!existing) {
    return json(
      { ok: false, message: "Feedback record not found." },
      { status: 404 },
    );
  }

  const success = await recordFeedback(feedbackId, rating as "bad" | "ok" | "good", comment);

  if (!success) {
    return json(
      { ok: false, message: "Failed to save feedback." },
      { status: 500 },
    );
  }

  return json({ ok: true, message: "Feedback recorded." });
};
