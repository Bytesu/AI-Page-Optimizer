import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { computeProductPageHealth } from "../app/lib/product-page-health.server";

describe("computeProductPageHealth", () => {
  const prev = process.env.BULK_LOW_SCORE_THRESHOLD;

  beforeEach(() => {
    delete process.env.BULK_LOW_SCORE_THRESHOLD;
  });

  afterEach(() => {
    if (prev === undefined) delete process.env.BULK_LOW_SCORE_THRESHOLD;
    else process.env.BULK_LOW_SCORE_THRESHOLD = prev;
  });

  it("scores empty product very low", () => {
    const r = computeProductPageHealth({ title: "", descriptionHtml: "" });
    expect(r.score).toBeLessThanOrEqual(10);
    expect(r.isLowConverting).toBe(true);
    expect(r.reasons).toContain("Missing product title");
    expect(r.reasons).toContain("Empty description");
  });

  it("scores well-structured product higher", () => {
    const r = computeProductPageHealth({
      title: "Premium Ergonomic Office Chair",
      descriptionHtml:
        "<h2>Comfort Meets Style</h2>" +
        "<p>" +
        "A very detailed description with plenty of words to fill the minimum. " +
        "This chair supports your back for long work sessions. " +
        "Made with premium materials for lasting durability. " +
        "Adjustable height, armrests, and lumbar support. " +
        "Breathable mesh keeps you cool all day. " +
        "Easy 15-minute assembly with included tools. " +
        "Five-star base with smooth rolling casters. " +
        "Weight capacity up to 300 lbs for all body types. " +
        "</p>" +
        "<ul><li>Adjustable lumbar</li><li>Breathable mesh</li></ul>" +
        "<strong>Buy now</strong>",
    });
    expect(r.score).toBeGreaterThan(45);
    expect(r.isLowConverting).toBe(false);
  });

  it("penalizes short title", () => {
    const r = computeProductPageHealth({
      title: "Chair",
      descriptionHtml: "<p>Some description text here and more words to fill out the minimum word count for the test.</p>",
    });
    expect(r.reasons).toContain("Title is very short");
  });

  it("penalizes thin description", () => {
    const r = computeProductPageHealth({
      title: "Premium Ergonomic Office Chair",
      descriptionHtml: "<p>Short description with a few words only.</p>",
    });
    expect(r.reasons).toContain("Description has very few words");
  });

  it("respects BULK_LOW_SCORE_THRESHOLD env", () => {
    process.env.BULK_LOW_SCORE_THRESHOLD = "90";
    const r = computeProductPageHealth({
      title: "Premium Ergonomic Office Chair",
      descriptionHtml:
        "<h2>Great</h2><ul><li>Item</li></ul>" +
        "<p>Some decent description with enough words to not be flagged as thin by the algorithm.</p>" +
        "<strong>CTA</strong>",
    });
    expect(r.isLowConverting).toBe(true);
  });

  it("clamps score between 0 and 100", () => {
    const r = computeProductPageHealth({ title: "", descriptionHtml: "" });
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
  });
});
