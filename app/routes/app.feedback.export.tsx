import type { LoaderFunctionArgs } from "@remix-run/node";
import { exportMerchantFeedbackCsv } from "../lib/merchant-feedback.server";
import { authenticate } from "../shopify.server";

function parseDays(raw: string | null): number {
  const n = raw ? Number.parseInt(raw, 10) : NaN;
  if (Number.isFinite(n) && n >= 1 && n <= 366) return n;
  return 90;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const days = parseDays(url.searchParams.get("days"));
  const csv = await exportMerchantFeedbackCsv(session.shop, days);
  const safeShop = session.shop.replace(/[^\w.-]+/g, "_");
  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="merchant-feedback_${safeShop}_${days}d.csv"`,
    },
  });
};

export default function FeedbackExportFallback() {
  return null;
}
