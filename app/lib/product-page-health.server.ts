import { htmlToPlainText } from "./description-preview";

export type PageHealthResult = {
  score: number;
  isLowConverting: boolean;
  reasons: string[];
};

function envThreshold(): number {
  const n = Number(process.env.BULK_LOW_SCORE_THRESHOLD);
  if (Number.isFinite(n) && n >= 0 && n <= 100) return n;
  return 45;
}

/**
 * Heuristic PDP health (no storefront analytics). Low score flags products worth optimizing.
 */
export function computeProductPageHealth(input: {
  title: string;
  descriptionHtml: string;
}): PageHealthResult {
  const title = input.title.trim();
  const plain = htmlToPlainText(input.descriptionHtml);
  const words = plain.split(/\s+/).filter(Boolean).length;
  const html = input.descriptionHtml ?? "";

  let score = 52;
  const reasons: string[] = [];

  if (!title) {
    score -= 28;
    reasons.push("Missing product title");
  } else if (title.length < 12) {
    score -= 10;
    reasons.push("Title is very short");
  }

  if (!plain) {
    score -= 38;
    reasons.push("Empty description");
  } else {
    if (words < 25) {
      score -= 18;
      reasons.push("Description has very few words");
    } else if (words < 70) {
      score -= 10;
      reasons.push("Description is thin");
    } else if (words > 120) {
      score += 6;
    }

    if (!/<(ul|ol)\b/i.test(html) && !/<h[23]\b/i.test(html)) {
      score -= 12;
      reasons.push("No bullet lists or subheadings in HTML");
    }

    if (plain.length > 40 && !/<strong\b|<\s*b\b/i.test(html)) {
      score -= 6;
      reasons.push("No bold emphasis in description");
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const threshold = envThreshold();

  return {
    score,
    isLowConverting: score < threshold,
    reasons,
  };
}
