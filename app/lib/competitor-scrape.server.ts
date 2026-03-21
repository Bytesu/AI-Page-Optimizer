import { load, type CheerioAPI } from "cheerio";
import { assertSafeHttpUrl } from "./competitor-url.server";

export type CompetitorPlatform = "shopify" | "amazon" | "aliexpress" | "unknown";

export type ScrapedCompetitorPage = {
  url: string;
  finalUrl: string;
  platform: CompetitorPlatform;
  pageTitle: string;
  snippetForModel: string;
  warning?: string;
};

const MAX_REDIRECTS = 8;
const MAX_BYTES = 2_000_000;
const SNIPPET_MAX = 12_000;

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function detectPlatform(hostname: string): CompetitorPlatform {
  const h = hostname.toLowerCase();
  if (h.includes("amazon.") || h.startsWith("amazon.")) return "amazon";
  if (h.startsWith("amazon")) return "amazon";
  if (h.includes("aliexpress.")) return "aliexpress";
  if (h.startsWith("aliexpress")) return "aliexpress";
  if (h.includes("myshopify.com")) return "shopify";
  return "unknown";
}

function readLdJsonProductChunks($: CheerioAPI): string[] {
  const out: string[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).text()?.trim();
    if (!raw) return;
    try {
      const data = JSON.parse(raw) as unknown;
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        const o = item as Record<string, unknown>;
        const t = o["@type"];
        const types = Array.isArray(t) ? t : t != null ? [t] : [];
        const isProduct = types.some((x) => String(x).toLowerCase() === "product");
        if (isProduct) {
          out.push(JSON.stringify(o).slice(0, 4000));
        }
      }
      const graph = (data as Record<string, unknown>)["@graph"];
      if (Array.isArray(graph)) {
        for (const node of graph) {
          if (!node || typeof node !== "object") continue;
          const o = node as Record<string, unknown>;
          if (String(o["@type"] || "").toLowerCase() === "product") {
            out.push(JSON.stringify(o).slice(0, 4000));
          }
        }
      }
    } catch {
      /* ignore malformed JSON-LD */
    }
  });
  return out;
}

function metaContent($: CheerioAPI, selector: string): string {
  const v = $(selector).attr("content");
  return typeof v === "string" ? v.trim() : "";
}

function amazonExtract($: CheerioAPI): string[] {
  const parts: string[] = [];
  const title = $("#productTitle").first().text().trim();
  if (title) parts.push(`Title: ${title}`);
  $("#feature-bullets ul li span.a-list-item").each((_, el) => {
    const t = $(el).text().trim();
    if (t) parts.push(`Bullet: ${t}`);
  });
  if (parts.length === 0) {
    $("#feature-bullets li").each((_, el) => {
      const t = $(el).text().trim();
      if (t) parts.push(`Bullet: ${t}`);
    });
  }
  return parts;
}

function buildSnippet(
  $: CheerioAPI,
  platform: CompetitorPlatform,
  pageTitle: string,
  finalUrl: string,
): { text: string; warning?: string } {
  const parts: string[] = [];
  parts.push(`URL: ${finalUrl}`);
  if (pageTitle) parts.push(`Document title: ${pageTitle}`);

  const ogTitle = metaContent($, 'meta[property="og:title"]');
  const ogDesc = metaContent($, 'meta[property="og:description"]');
  if (ogTitle) parts.push(`OpenGraph title: ${ogTitle}`);
  if (ogDesc) parts.push(`OpenGraph description: ${ogDesc}`);

  const ld = readLdJsonProductChunks($);
  if (ld.length) {
    parts.push("JSON-LD Product data (excerpt):");
    parts.push(...ld);
  }

  let amazonParts: string[] = [];
  if (platform === "amazon") {
    amazonParts = amazonExtract($);
    if (amazonParts.length) {
      parts.push("Amazon-specific extraction:");
      parts.push(...amazonParts);
    }
  }

  $("script, style, noscript, svg, iframe, template").remove();
  const bodyText = $("body").text().replace(/\s+/g, " ").trim();
  const generic = bodyText.slice(0, 8000);
  if (generic) {
    parts.push("Visible page text (truncated):");
    parts.push(generic);
  }

  let warning: string | undefined;
  if (platform === "amazon" && amazonParts.length === 0 && !ogTitle) {
    warning =
      "Amazon often serves bot-challenge pages; extracted text may be thin. Try a public Shopify PDP URL for richer results.";
  }
  if (platform === "aliexpress" && bodyText.length < 400) {
    warning =
      "AliExpress pages are mostly client-rendered; visible HTML may be minimal. Results still use whatever text was returned.";
  }

  const text = parts.join("\n\n").slice(0, SNIPPET_MAX);
  return { text, warning };
}

async function fetchHtmlWithSafeRedirects(startUrl: string): Promise<{ finalUrl: string; html: string }> {
  let url = assertSafeHttpUrl(startUrl);

  for (let r = 0; r < MAX_REDIRECTS; r++) {
    const res = await fetch(url, {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(22_000),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) {
        throw new Error("Redirect response missing Location header.");
      }
      url = assertSafeHttpUrl(new URL(loc, url).href);
      continue;
    }

    if (!res.ok) {
      throw new Error(`Page returned HTTP ${res.status}.`);
    }

    const ab = await res.arrayBuffer();
    if (ab.byteLength > MAX_BYTES) {
      throw new Error("Page is too large to process.");
    }

    const html = new TextDecoder("utf-8", { fatal: false }).decode(ab);
    return { finalUrl: url, html };
  }

  throw new Error("Too many redirects.");
}

export async function scrapeCompetitorPage(urlInput: string): Promise<ScrapedCompetitorPage> {
  const { finalUrl, html } = await fetchHtmlWithSafeRedirects(urlInput);
  let host: string;
  try {
    host = new URL(finalUrl).hostname;
  } catch {
    host = "";
  }
  const platform = detectPlatform(host);
  const $ = load(html);
  const pageTitle = $("title").first().text().trim();
  const { text: snippetForModel, warning } = buildSnippet($, platform, pageTitle, finalUrl);

  return {
    url: urlInput.trim(),
    finalUrl,
    platform,
    pageTitle,
    snippetForModel,
    warning,
  };
}
