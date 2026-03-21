import type { OutputLang } from "./output-languages";

type AdminGraphql = {
  graphql: (
    query: string,
    options?: { variables?: Record<string, unknown> },
  ) => Promise<Response>;
};

function mapLocaleString(locale: string): OutputLang {
  const l = locale.trim().toLowerCase();
  if (l.startsWith("zh")) return "zh";
  if (l.startsWith("es")) return "es";
  if (l.startsWith("de")) return "de";
  return "en";
}

function mapAcceptLanguageHeader(header: string | null): OutputLang {
  if (!header?.trim()) return "en";
  const first = header.split(",")[0]?.trim().toLowerCase() ?? "";
  if (first.startsWith("zh")) return "zh";
  if (first.startsWith("es")) return "es";
  if (first.startsWith("de")) return "de";
  return "en";
}

/**
 * Prefer shop primary published locale, then Accept-Language.
 */
export async function detectMerchantOutputLanguage(
  request: Request,
  admin: AdminGraphql,
): Promise<OutputLang> {
  try {
    const response = await admin.graphql(
      `#graphql
        query ShopLocalesForApp {
          shopLocales(first: 25) {
            nodes {
              locale
              primary
              published
            }
          }
        }`,
    );
    const payload = await response.json();
    type LocNode = { locale?: string; primary?: boolean; published?: boolean };
    const conn = payload.data?.shopLocales as
      | { nodes?: LocNode[]; edges?: Array<{ node?: LocNode }> }
      | undefined;
    let nodes: LocNode[] = [];
    if (Array.isArray(conn?.nodes)) {
      nodes = conn.nodes;
    } else if (Array.isArray(conn?.edges)) {
      nodes = conn.edges.map((e) => e.node).filter((n): n is LocNode => n != null);
    }
    if (nodes.length > 0) {
      const primary = nodes.find((n) => n.primary);
      const publishedPrimary = nodes.find((n) => n.primary && n.published !== false);
      const pick = publishedPrimary || primary || nodes.find((n) => n.published !== false) || nodes[0];
      const loc = pick?.locale;
      if (typeof loc === "string" && loc.trim()) {
        return mapLocaleString(loc);
      }
    }
  } catch {
    /* fall through */
  }

  return mapAcceptLanguageHeader(request.headers.get("accept-language"));
}

export function detectLanguageFromRequestOnly(request: Request): OutputLang {
  return mapAcceptLanguageHeader(request.headers.get("accept-language"));
}
