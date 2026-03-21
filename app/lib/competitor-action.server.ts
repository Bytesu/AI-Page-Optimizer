import { json } from "@remix-run/node";
import { analyzeCompetitorsWithAi, type CompetitorAnalysisResult } from "./competitor-ai.server";
import { assertSafeHttpUrl } from "./competitor-url.server";
import { scrapeCompetitorPage, type ScrapedCompetitorPage } from "./competitor-scrape.server";
import { planFeatures } from "./subscription-plan";
import { getSubscriptionTierForShop } from "./subscription.server";

export type CompetitorActionData =
  | {
      ok: true;
      result: CompetitorAnalysisResult;
      scrapeMeta: Array<{
        url: string;
        finalUrl: string;
        platform: ScrapedCompetitorPage["platform"];
        warning?: string;
      }>;
    }
  | { ok: false; message: string };

function collectUrls(form: FormData): string[] {
  const raw = [
    String(form.get("competitorUrl1") || "").trim(),
    String(form.get("competitorUrl2") || "").trim(),
    String(form.get("competitorUrl3") || "").trim(),
  ];
  return raw.filter(Boolean);
}

export async function handleCompetitorAnalysisAction(
  request: Request,
  shop: string,
): Promise<Response> {
  const form = await request.formData();
  const intent = String(form.get("intent") || "");
  if (intent !== "analyzeCompetitors") {
    return json<CompetitorActionData>({ ok: false, message: "Unknown action." }, { status: 400 });
  }

  if (!planFeatures(await getSubscriptionTierForShop(shop)).competitors) {
    return json<CompetitorActionData>(
      {
        ok: false,
        message: "Competitor analysis requires the Advanced plan. Open Billing to upgrade.",
      },
      { status: 402 },
    );
  }

  const merchantTitle = String(form.get("merchantTitle") || "").trim();
  const merchantDescription = String(form.get("merchantDescription") || "");

  if (!merchantTitle) {
    return json<CompetitorActionData>(
      { ok: false, message: "Enter your product title so the AI can compare positioning." },
      { status: 400 },
    );
  }

  const urls = collectUrls(form);
  if (urls.length === 0) {
    return json<CompetitorActionData>(
      { ok: false, message: "Add at least one competitor product URL." },
      { status: 400 },
    );
  }

  if (!process.env.OPENAI_API_KEY?.trim()) {
    return json<CompetitorActionData>(
      { ok: false, message: "Add OPENAI_API_KEY to your environment to run competitor analysis." },
      { status: 400 },
    );
  }

  const validatedUrls: string[] = [];
  for (const u of urls) {
    try {
      validatedUrls.push(assertSafeHttpUrl(u));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Invalid URL.";
      return json<CompetitorActionData>(
        { ok: false, message: `Invalid competitor URL (${u}): ${msg}` },
        { status: 400 },
      );
    }
  }

  const pages: ScrapedCompetitorPage[] = [];
  const errors: string[] = [];

  for (const u of validatedUrls) {
    try {
      pages.push(await scrapeCompetitorPage(u));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Fetch failed.";
      errors.push(`${u}: ${msg}`);
    }
  }

  if (pages.length === 0) {
    return json<CompetitorActionData>(
      {
        ok: false,
        message:
          errors.length > 0
            ? `Could not fetch any competitor pages. ${errors.join(" | ")}`
            : "Could not fetch competitor pages.",
      },
      { status: 502 },
    );
  }

  try {
    const result = await analyzeCompetitorsWithAi({
      merchantTitle,
      merchantDescription,
      pages,
      openAiContext: { shop, rateLimitKey: shop },
    });

    const scrapeMeta = pages.map((p) => ({
      url: p.url,
      finalUrl: p.finalUrl,
      platform: p.platform,
      warning: p.warning,
    }));

    return json<CompetitorActionData>({ ok: true, result, scrapeMeta });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Analysis failed.";
    const status = message.includes("Missing OPENAI_API_KEY") ? 400 : 502;
    return json<CompetitorActionData>({ ok: false, message }, { status });
  }
}
