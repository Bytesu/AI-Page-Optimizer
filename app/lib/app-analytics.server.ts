import prisma from "../db.server";

const DETAIL_MAX = 480;

export const ANALYTICS_KIND = {
  STRUCTURED_GENERATE_OK: "structured_generate_ok",
  STRUCTURED_GENERATE_ERR: "structured_generate_err",
  STRUCTURED_SAVE_OK: "structured_save_ok",
  STRUCTURED_SAVE_ERR: "structured_save_err",
  SEO_GENERATE_OK: "seo_generate_ok",
  SEO_GENERATE_ERR: "seo_generate_err",
  SEO_SAVE_OK: "seo_save_ok",
  SEO_SAVE_ERR: "seo_save_err",
  BULK_AI_OK: "bulk_ai_ok",
  BULK_AI_ERR: "bulk_ai_err",
} as const;

export type AnalyticsProductRow = {
  productGid: string;
  numericId: string | null;
  structuredGenerations: number;
  structuredGenerationErrors: number;
  structuredSaves: number;
  structuredSaveErrors: number;
  bulkAiSuccess: number;
  bulkAiErrors: number;
  seoGenerations: number;
  seoGenerationErrors: number;
  seoSaves: number;
  seoSaveErrors: number;
  lastActivityIso: string;
  /** Conversion rate (saves/generations) for structured flow in % */
  structuredConversionRate: number | null;
};

export type ProductPerformanceRank = AnalyticsProductRow & {
  rank: number;
};

export type AnalyticsSummary = {
  sinceDays: number;
  structuredGenerateOk: number;
  structuredGenerateErr: number;
  structuredSaveOk: number;
  structuredSaveErr: number;
  seoGenerateOk: number;
  seoGenerateErr: number;
  seoSaveOk: number;
  seoSaveErr: number;
  bulkAiOk: number;
  bulkAiErr: number;
  /** Saves / generations for structured variation flow (in-app funnel, not storefront orders). */
  saveAfterGenerateRatePercent: number | null;
};

export type AnalyticsRecentRow = {
  id: string;
  kind: string;
  productGid: string | null;
  language: string | null;
  detail: string | null;
  createdAtIso: string;
};

/** UTC calendar day (YYYY-MM-DD) aggregates for charts. */
export type AnalyticsDayBucket = {
  day: string;
  structuredGenerateOk: number;
  structuredSaveOk: number;
  seoGenerateOk: number;
  seoSaveOk: number;
  bulkAiOk: number;
  errorEvents: number;
};

export function parseContextProductGid(form: FormData): string | null {
  const raw = String(form.get("contextProductId") || "").trim();
  return /^gid:\/\/shopify\/Product\/\d+$/.test(raw) ? raw : null;
}

export function numericIdFromProductGid(gid: string | null | undefined): string | null {
  if (!gid) return null;
  const m = /^gid:\/\/shopify\/Product\/(\d+)$/.exec(gid.trim());
  return m ? m[1] : null;
}

export async function recordAppAnalyticsEvent(input: {
  shop: string;
  kind: string;
  productGid?: string | null;
  language?: string | null;
  detail?: string | null;
}): Promise<void> {
  try {
    await prisma.appAnalyticsEvent.create({
      data: {
        shop: input.shop,
        productGid: input.productGid ?? null,
        kind: input.kind,
        language: input.language ?? null,
        detail: input.detail ? input.detail.slice(0, DETAIL_MAX) : null,
      },
    });
  } catch {
    /* analytics must never break merchant flows */
  }
}

/** Fire-and-forget wrapper */
export function logAnalyticsEvent(input: Parameters<typeof recordAppAnalyticsEvent>[0]): void {
  void recordAppAnalyticsEvent(input);
}

function emptyDayBucket(day: string): AnalyticsDayBucket {
  return {
    day,
    structuredGenerateOk: 0,
    structuredSaveOk: 0,
    seoGenerateOk: 0,
    seoSaveOk: 0,
    bulkAiOk: 0,
    errorEvents: 0,
  };
}

function incrementDayBucket(
  map: Map<string, AnalyticsDayBucket>,
  day: string,
  kind: string,
): void {
  const row = map.get(day) ?? emptyDayBucket(day);
  switch (kind) {
    case ANALYTICS_KIND.STRUCTURED_GENERATE_OK:
      row.structuredGenerateOk++;
      break;
    case ANALYTICS_KIND.STRUCTURED_SAVE_OK:
      row.structuredSaveOk++;
      break;
    case ANALYTICS_KIND.SEO_GENERATE_OK:
      row.seoGenerateOk++;
      break;
    case ANALYTICS_KIND.SEO_SAVE_OK:
      row.seoSaveOk++;
      break;
    case ANALYTICS_KIND.BULK_AI_OK:
      row.bulkAiOk++;
      break;
    case ANALYTICS_KIND.STRUCTURED_GENERATE_ERR:
    case ANALYTICS_KIND.STRUCTURED_SAVE_ERR:
    case ANALYTICS_KIND.SEO_GENERATE_ERR:
    case ANALYTICS_KIND.SEO_SAVE_ERR:
    case ANALYTICS_KIND.BULK_AI_ERR:
      row.errorEvents++;
      break;
    default:
      break;
  }
  map.set(day, row);
}

function buildByDaySeries(
  events: { createdAt: Date; kind: string }[],
  since: Date,
): AnalyticsDayBucket[] {
  const map = new Map<string, AnalyticsDayBucket>();
  const now = new Date();
  const endDay = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  for (const ev of events) {
    const d = ev.createdAt;
    const day = d.toISOString().slice(0, 10);
    incrementDayBucket(map, day, ev.kind);
  }
  const out: AnalyticsDayBucket[] = [];
  const cursor = new Date(
    Date.UTC(since.getUTCFullYear(), since.getUTCMonth(), since.getUTCDate()),
  );
  while (cursor <= endDay) {
    const key = cursor.toISOString().slice(0, 10);
    out.push(map.get(key) ?? emptyDayBucket(key));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

export async function getAnalyticsForShop(
  shop: string,
  days: number,
): Promise<{
  summary: AnalyticsSummary;
  byProduct: AnalyticsProductRow[];
  recent: AnalyticsRecentRow[];
  byDay: AnalyticsDayBucket[];
}> {
  const sinceDays = Math.min(366, Math.max(1, Math.floor(days)));
  const since = new Date(Date.now() - sinceDays * 86400000);

  const events = await prisma.appAnalyticsEvent.findMany({
    where: {
      shop,
      createdAt: { gte: since },
    },
    orderBy: { createdAt: "desc" },
    take: 20000,
  });

  const summary: AnalyticsSummary = {
    sinceDays,
    structuredGenerateOk: 0,
    structuredGenerateErr: 0,
    structuredSaveOk: 0,
    structuredSaveErr: 0,
    seoGenerateOk: 0,
    seoGenerateErr: 0,
    seoSaveOk: 0,
    seoSaveErr: 0,
    bulkAiOk: 0,
    bulkAiErr: 0,
    saveAfterGenerateRatePercent: null,
  };

  const productMap = new Map<
    string,
    Omit<AnalyticsProductRow, "numericId" | "productGid"> & { productGid: string }
  >();

  function ensureRow(gid: string) {
    const existing = productMap.get(gid);
    if (existing) return existing;
    const row = {
      productGid: gid,
      structuredGenerations: 0,
      structuredGenerationErrors: 0,
      structuredSaves: 0,
      structuredSaveErrors: 0,
      bulkAiSuccess: 0,
      bulkAiErrors: 0,
      seoGenerations: 0,
      seoGenerationErrors: 0,
      seoSaves: 0,
      seoSaveErrors: 0,
      lastActivityIso: new Date(0).toISOString(),
    };
    productMap.set(gid, row);
    return row;
  }

  for (const ev of events) {
    switch (ev.kind) {
      case ANALYTICS_KIND.STRUCTURED_GENERATE_OK:
        summary.structuredGenerateOk++;
        break;
      case ANALYTICS_KIND.STRUCTURED_GENERATE_ERR:
        summary.structuredGenerateErr++;
        break;
      case ANALYTICS_KIND.STRUCTURED_SAVE_OK:
        summary.structuredSaveOk++;
        break;
      case ANALYTICS_KIND.STRUCTURED_SAVE_ERR:
        summary.structuredSaveErr++;
        break;
      case ANALYTICS_KIND.SEO_GENERATE_OK:
        summary.seoGenerateOk++;
        break;
      case ANALYTICS_KIND.SEO_GENERATE_ERR:
        summary.seoGenerateErr++;
        break;
      case ANALYTICS_KIND.SEO_SAVE_OK:
        summary.seoSaveOk++;
        break;
      case ANALYTICS_KIND.SEO_SAVE_ERR:
        summary.seoSaveErr++;
        break;
      case ANALYTICS_KIND.BULK_AI_OK:
        summary.bulkAiOk++;
        break;
      case ANALYTICS_KIND.BULK_AI_ERR:
        summary.bulkAiErr++;
        break;
      default:
        break;
    }

    const gid = ev.productGid;
    if (gid) {
      const row = ensureRow(gid);
      const t = ev.createdAt.toISOString();
      if (t > row.lastActivityIso) row.lastActivityIso = t;

      switch (ev.kind) {
        case ANALYTICS_KIND.STRUCTURED_GENERATE_OK:
          row.structuredGenerations++;
          break;
        case ANALYTICS_KIND.STRUCTURED_GENERATE_ERR:
          row.structuredGenerationErrors++;
          break;
        case ANALYTICS_KIND.STRUCTURED_SAVE_OK:
          row.structuredSaves++;
          break;
        case ANALYTICS_KIND.STRUCTURED_SAVE_ERR:
          row.structuredSaveErrors++;
          break;
        case ANALYTICS_KIND.BULK_AI_OK:
          row.bulkAiSuccess++;
          break;
        case ANALYTICS_KIND.BULK_AI_ERR:
          row.bulkAiErrors++;
          break;
        case ANALYTICS_KIND.SEO_GENERATE_OK:
          row.seoGenerations++;
          break;
        case ANALYTICS_KIND.SEO_GENERATE_ERR:
          row.seoGenerationErrors++;
          break;
        case ANALYTICS_KIND.SEO_SAVE_OK:
          row.seoSaves++;
          break;
        case ANALYTICS_KIND.SEO_SAVE_ERR:
          row.seoSaveErrors++;
          break;
        default:
          break;
      }
    }
  }

  if (summary.structuredGenerateOk > 0) {
    summary.saveAfterGenerateRatePercent = Math.round(
      (summary.structuredSaveOk / summary.structuredGenerateOk) * 1000,
    ) / 10;
  }

  const byProduct: AnalyticsProductRow[] = [...productMap.values()]
    .map((r) => {
      const conversionRate =
        r.structuredGenerations > 0
          ? Math.round((r.structuredSaves / r.structuredGenerations) * 1000) / 10
          : null;
      return {
        productGid: r.productGid,
        numericId: numericIdFromProductGid(r.productGid),
        structuredGenerations: r.structuredGenerations,
        structuredGenerationErrors: r.structuredGenerationErrors,
        structuredSaves: r.structuredSaves,
        structuredSaveErrors: r.structuredSaveErrors,
        bulkAiSuccess: r.bulkAiSuccess,
        bulkAiErrors: r.bulkAiErrors,
        seoGenerations: r.seoGenerations,
        seoGenerationErrors: r.seoGenerationErrors,
        seoSaves: r.seoSaves,
        seoSaveErrors: r.seoSaveErrors,
        lastActivityIso: r.lastActivityIso,
        structuredConversionRate: conversionRate,
      };
    })
    .sort((a, b) => b.lastActivityIso.localeCompare(a.lastActivityIso));

  const recent: AnalyticsRecentRow[] = events.slice(0, 80).map((e) => ({
    id: e.id,
    kind: e.kind,
    productGid: e.productGid,
    language: e.language,
    detail: e.detail,
    createdAtIso: e.createdAt.toISOString(),
  }));

  const byDay = buildByDaySeries(events, since);

  return { summary, byProduct, recent, byDay };
}

export async function exportAnalyticsCsv(shop: string, days: number): Promise<string> {
  const sinceDays = Math.min(366, Math.max(1, Math.floor(days)));
  const since = new Date(Date.now() - sinceDays * 86400000);
  const rows = await prisma.appAnalyticsEvent.findMany({
    where: { shop, createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
    take: 25000,
  });

  const header = ["createdAt", "kind", "productGid", "language", "detail"];
  const lines = [header.join(",")];
  for (const r of rows) {
    const cells = [
      r.createdAt.toISOString(),
      r.kind,
      r.productGid ?? "",
      r.language ?? "",
      r.detail ?? "",
    ].map(csvEscapeCell);
    lines.push(cells.join(","));
  }
  return lines.join("\n");
}

function csvEscapeCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Get top performing products by conversion rate and activity
 * Returns products with at least minGenerations completions, ranked by conversion rate
 */
export function getTopPerformingProducts(
  products: AnalyticsProductRow[],
  minGenerations: number = 1,
  limit: number = 5,
): ProductPerformanceRank[] {
  return products
    .filter((p) => p.structuredGenerations >= minGenerations && p.structuredConversionRate !== null)
    .sort(
      (a, b) =>
        (b.structuredConversionRate ?? 0) - (a.structuredConversionRate ?? 0) ||
        b.structuredGenerations - a.structuredGenerations,
    )
    .slice(0, limit)
    .map((p, idx) => ({
      ...p,
      rank: idx + 1,
    }));
}
