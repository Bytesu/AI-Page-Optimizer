import prisma from "../db.server";
import type { FeedbackCategory } from "./merchant-feedback";

const MAX_MESSAGE = 4000;
const MAX_EMAIL = 320;

export function sanitizeFeedbackMessage(raw: string): string {
  return raw.trim().slice(0, MAX_MESSAGE);
}

export function sanitizeFeedbackEmail(raw: string): string | null {
  const t = raw.trim().slice(0, MAX_EMAIL);
  if (!t) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return null;
  return t;
}

export async function saveMerchantFeedback(input: {
  shop: string;
  category: FeedbackCategory;
  message: string;
  contactEmail: string | null;
}): Promise<void> {
  const message = sanitizeFeedbackMessage(input.message);
  if (!message) {
    throw new Error("Message is required.");
  }
  await prisma.merchantFeedback.create({
    data: {
      shop: input.shop,
      category: input.category,
      message,
      contactEmail: input.contactEmail,
    },
  });
}

function csvEscapeCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Export MerchantFeedback rows as CSV for a given shop.
 * Returns UTF-8 text (caller should prepend BOM if needed).
 */
export async function exportMerchantFeedbackCsv(
  shop: string,
  days: number,
): Promise<string> {
  const sinceDays = Math.min(366, Math.max(1, Math.floor(days)));
  const since = new Date(Date.now() - sinceDays * 86400000);

  const rows = await prisma.merchantFeedback.findMany({
    where: { shop, createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
    take: 10000,
  });

  const header = ["createdAt", "category", "message", "contactEmail"];
  const lines = [header.join(",")];
  for (const r of rows) {
    const cells = [
      r.createdAt.toISOString(),
      r.category,
      r.message,
      r.contactEmail ?? "",
    ].map(csvEscapeCell);
    lines.push(cells.join(","));
  }
  return lines.join("\n");
}
