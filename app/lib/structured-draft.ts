import type { StructuredProductContent } from "./ai-copy.server";

export type StructuredEditorDraft = {
  headline: string;
  pain_point: string;
  benefitsText: string;
  featuresText: string;
  useCasesText: string;
  cta: string;
};

export function emptyStructuredEditorDraft(): StructuredEditorDraft {
  return {
    headline: "",
    pain_point: "",
    benefitsText: "",
    featuresText: "",
    useCasesText: "",
    cta: "",
  };
}

export function structuredToDraft(s: StructuredProductContent): StructuredEditorDraft {
  return {
    headline: s.headline,
    pain_point: s.pain_point,
    benefitsText: s.benefits.join("\n"),
    featuresText: s.features.join("\n"),
    useCasesText: s.use_cases.join("\n"),
    cta: s.cta,
  };
}

export function linesToBullets(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

export function draftToStructured(d: StructuredEditorDraft): StructuredProductContent {
  return {
    headline: d.headline.trim(),
    pain_point: d.pain_point.trim(),
    benefits: linesToBullets(d.benefitsText),
    features: linesToBullets(d.featuresText),
    use_cases: linesToBullets(d.useCasesText),
    cta: d.cta.trim(),
  };
}
