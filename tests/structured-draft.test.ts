import { describe, it, expect } from "vitest";
import {
  emptyStructuredEditorDraft,
  structuredToDraft,
  draftToStructured,
  linesToBullets,
} from "../app/lib/structured-draft";
import type { StructuredProductContent } from "../app/lib/ai-copy.server";

describe("structured-draft", () => {
  it("emptyStructuredEditorDraft returns blank fields", () => {
    const d = emptyStructuredEditorDraft();
    expect(d.headline).toBe("");
    expect(d.pain_point).toBe("");
    expect(d.benefitsText).toBe("");
    expect(d.featuresText).toBe("");
    expect(d.useCasesText).toBe("");
    expect(d.cta).toBe("");
  });

  it("round-trips structured → draft → structured", () => {
    const original: StructuredProductContent = {
      headline: "Top Product",
      pain_point: "Problem solved",
      benefits: ["Fast", "Reliable"],
      features: ["Feature A", "Feature B"],
      use_cases: ["Work", "Play"],
      cta: "Buy now",
    };
    const draft = structuredToDraft(original);
    expect(draft.benefitsText).toBe("Fast\nReliable");
    expect(draft.featuresText).toBe("Feature A\nFeature B");

    const roundTripped = draftToStructured(draft);
    expect(roundTripped).toEqual(original);
  });

  it("linesToBullets filters empty lines", () => {
    expect(linesToBullets("a\n\nb\n  \nc")).toEqual(["a", "b", "c"]);
  });

  it("linesToBullets trims whitespace", () => {
    expect(linesToBullets("  hello  \n  world  ")).toEqual(["hello", "world"]);
  });

  it("draftToStructured trims fields", () => {
    const d = emptyStructuredEditorDraft();
    d.headline = "  spaced  ";
    d.cta = "  buy  ";
    const s = draftToStructured(d);
    expect(s.headline).toBe("spaced");
    expect(s.cta).toBe("buy");
  });
});
