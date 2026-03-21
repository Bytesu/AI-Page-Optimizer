import type { StructuredProductContent } from "./ai-copy.server";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Shopify product description HTML from structured content.
 * Shape: h2 headline, p pain point, ul benefits, ul features, p use cases (br-separated), strong CTA.
 */
export function structuredContentToDescriptionHtml(
  content: StructuredProductContent,
): string {
  const headline = content.headline.trim();
  const pain = content.pain_point.trim();
  const cta = content.cta.trim();

  const ul = (items: string[]) =>
    items.length
      ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
      : "";

  const useCasesParagraph =
    content.use_cases.length > 0
      ? `<p>${content.use_cases.map((u) => escapeHtml(u)).join("<br/>")}</p>`
      : "";

  const parts: string[] = [];
  if (headline) parts.push(`<h2>${escapeHtml(headline)}</h2>`);
  if (pain) parts.push(`<p>${escapeHtml(pain)}</p>`);

  const benefitsUl = ul(content.benefits);
  if (benefitsUl) parts.push(benefitsUl);

  const featuresUl = ul(content.features);
  if (featuresUl) parts.push(featuresUl);

  if (useCasesParagraph) parts.push(useCasesParagraph);
  if (cta) parts.push(`<strong>${escapeHtml(cta)}</strong>`);

  return parts.join("\n");
}
