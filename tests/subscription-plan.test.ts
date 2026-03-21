import { describe, it, expect } from "vitest";
import { planFeatures } from "../app/lib/subscription-plan";

describe("planFeatures", () => {
  it("free tier is basic only", () => {
    const f = planFeatures("free");
    expect(f.conversionScoring3Variations).toBe(false);
    expect(f.seoGeo).toBe(false);
    expect(f.bulkOptimize).toBe(false);
  });

  it("pro unlocks CRO and SEO", () => {
    const f = planFeatures("pro");
    expect(f.conversionScoring3Variations).toBe(true);
    expect(f.seoGeo).toBe(true);
    expect(f.bulkOptimize).toBe(false);
  });

  it("advanced unlocks automation surface", () => {
    const f = planFeatures("advanced");
    expect(f.bulkOptimize).toBe(true);
    expect(f.automationCron).toBe(true);
  });
});
