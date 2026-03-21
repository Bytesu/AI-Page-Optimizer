/**
 * Variation Feedback Collection & Management
 *
 * Collects user ratings on generated product content variations:
 * - Tracks which variations users save (paired with VariationFeedback model)
 * - Exposes feedback metrics for analytics dashboard
 * - Handles feedback quality & prompt iteration data
 */

import prisma from "../db.server";

export type FeedbackStats = {
  totalResponses: number;
  goodCount: number;
  okCount: number;
  badCount: number;
  goodPercentage: number;
  avgScoreNum: number; // 0=bad, 1=ok, 2=good
};

/**
 * Get feedback statistics for a shop (all time or time-windowed)
 */
export async function getFeedbackStatsForShop(
  shop: string,
  days: number = 30,
): Promise<FeedbackStats> {
  const seit = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const feedbackRows = await prisma.variationFeedback.findMany({
    where: {
      shop,
      rating: { not: null },
      respondedAt: { gte: seit },
    },
    select: { rating: true },
  });

  const totalResponses = feedbackRows.length;
  if (totalResponses === 0) {
    return {
      totalResponses: 0,
      goodCount: 0,
      okCount: 0,
      badCount: 0,
      goodPercentage: 0,
      avgScoreNum: 0,
    };
  }

  let goodCount = 0;
  let okCount = 0;
  let badCount = 0;
  let scoreSum = 0;

  for (const row of feedbackRows) {
    if (row.rating === "good") {
      goodCount++;
      scoreSum += 2;
    } else if (row.rating === "ok") {
      okCount++;
      scoreSum += 1;
    } else if (row.rating === "bad") {
      badCount++;
      scoreSum += 0;
    }
  }

  return {
    totalResponses,
    goodCount,
    okCount,
    badCount,
    goodPercentage: Math.round((goodCount / totalResponses) * 100),
    avgScoreNum: scoreSum / totalResponses,
  };
}

/**
 * Get feedback breakdown by product
 */
export async function getFeedbackByProduct(
  shop: string,
  days: number = 30,
): Promise<
  Array<{
    productGid: string;
    totalResponses: number;
    goodPercentage: number;
  }>
> {
  const seit = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const rows = await prisma.variationFeedback.groupBy({
    by: ["productGid"],
    where: {
      shop,
      rating: { not: null },
      respondedAt: { gte: seit },
    },
    _count: { id: true },
  });

  const results = [];
  for (const row of rows) {
    const goodCount = await prisma.variationFeedback.count({
      where: {
        shop,
        productGid: row.productGid,
        rating: "good",
        respondedAt: { gte: seit },
      },
    });

    results.push({
      productGid: row.productGid,
      totalResponses: row._count.id,
      goodPercentage: Math.round((goodCount / row._count.id) * 100),
    });
  }

  return results.sort((a, b) => b.totalResponses - a.totalResponses);
}

/**
 * Get unresponded variations (saved 3+ days ago, no feedback yet)
 * Used for email reminders
 */
export async function getUnrespondedVariations(
  shop: string,
  daysSinceSave: number = 3,
): Promise<
  Array<{
    id: string;
    productGid: string;
    outputLanguage: string;
    variationIndex: number | null;
    savedAt: Date | null;
  }>
> {
  const threshold = new Date(Date.now() - daysSinceSave * 24 * 60 * 60 * 1000);

  return await prisma.variationFeedback.findMany({
    where: {
      shop,
      rating: null,
      savedAt: { lt: threshold },
    },
    select: {
      id: true,
      productGid: true,
      outputLanguage: true,
      variationIndex: true,
      savedAt: true,
    },
    take: 10, // Limit to 10 per reminder batch
  });
}

/**
 * Record a user's feedback response
 */
export async function recordFeedback(
  feedbackId: string,
  rating: "bad" | "ok" | "good",
  comment?: string,
): Promise<boolean> {
  try {
    await prisma.variationFeedback.update({
      where: { id: feedbackId },
      data: {
        rating,
        comment,
        respondedAt: new Date(),
      },
    });
    return true;
  } catch (e) {
    console.error("Failed to record feedback:", e);
    return false;
  }
}

/**
 * Variation index to human-readable label
 */
export function variationLabel(index: number | null | undefined): string {
  if (index === null || index === undefined) return "Unknown";
  return `Version ${index + 1}`;
}

/**
 * Get feedback trend data grouped by day
 * Used for trend visualization
 */
export type FeedbackTrendBucket = {
  day: string;
  goodCount: number;
  okCount: number;
  badCount: number;
  totalCount: number;
};

function emptyFeedbackBucket(day: string): FeedbackTrendBucket {
  return {
    day,
    goodCount: 0,
    okCount: 0,
    badCount: 0,
    totalCount: 0,
  };
}

export async function getFeedbackTrendForShop(
  shop: string,
  days: number = 30,
): Promise<FeedbackTrendBucket[]> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const now = new Date();
  const endDay = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  const feedbackRows = await prisma.variationFeedback.findMany({
    where: {
      shop,
      rating: { not: null },
      respondedAt: { gte: since },
    },
    select: {
      rating: true,
      respondedAt: true,
    },
  });

  const map = new Map<string, FeedbackTrendBucket>();

  for (const row of feedbackRows) {
    const day = row.respondedAt?.toISOString().slice(0, 10) ?? "";
    if (!day) continue;

    const bucket = map.get(day) ?? emptyFeedbackBucket(day);
    if (row.rating === "good") {
      bucket.goodCount++;
    } else if (row.rating === "ok") {
      bucket.okCount++;
    } else if (row.rating === "bad") {
      bucket.badCount++;
    }
    bucket.totalCount++;
    map.set(day, bucket);
  }

  const out: FeedbackTrendBucket[] = [];
  const cursor = new Date(
    Date.UTC(since.getUTCFullYear(), since.getUTCMonth(), since.getUTCDate()),
  );
  while (cursor <= endDay) {
    const key = cursor.toISOString().slice(0, 10);
    out.push(map.get(key) ?? emptyFeedbackBucket(key));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return out;
}
