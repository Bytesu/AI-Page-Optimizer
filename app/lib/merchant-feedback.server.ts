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
