import { describe, it, expect } from "vitest";
import { structuredContentToDescriptionHtml } from "../app/lib/structured-to-html";
import type { StructuredProductContent } from "../app/lib/ai-copy.server";

const full: StructuredProductContent = {
  headline: "Best Widget Ever",
  pain_point: "Tired of broken widgets?",
  benefits: ["Durable", "Lightweight"],
  features: ["Aluminum frame", "5-year warranty"],
  use_cases: ["Home office", "Travel"],
  cta: "Order yours today!",
};

describe("structuredContentToDescriptionHtml", () => {
  it("renders all sections", () => {
    const html = structuredContentToDescriptionHtml(full);
    expect(html).toContain("<h2>Best Widget Ever</h2>");
    expect(html).toContain("<p>Tired of broken widgets?</p>");
    expect(html).toContain("<li>Durable</li>");
    expect(html).toContain("<li>Aluminum frame</li>");
    expect(html).toContain("Home office<br/>Travel");
    expect(html).toContain("<strong>Order yours today!</strong>");
  });

  it("escapes HTML entities in content", () => {
    const content: StructuredProductContent = {
      headline: 'The "Best" <Widget>',
      pain_point: "A & B",
      benefits: ["<script>alert(1)</script>"],
      features: [],
      use_cases: [],
      cta: "",
    };
    const html = structuredContentToDescriptionHtml(content);
    expect(html).toContain("&lt;Widget&gt;");
    expect(html).toContain("&quot;Best&quot;");
    expect(html).toContain("A &amp; B");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("omits empty sections", () => {
    const minimal: StructuredProductContent = {
      headline: "Title",
      pain_point: "",
      benefits: [],
      features: [],
      use_cases: [],
      cta: "",
    };
    const html = structuredContentToDescriptionHtml(minimal);
    expect(html).toBe("<h2>Title</h2>");
    expect(html).not.toContain("<ul>");
    expect(html).not.toContain("<strong>");
  });
});
