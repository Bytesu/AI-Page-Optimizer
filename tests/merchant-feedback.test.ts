import { describe, it, expect } from "vitest";
import { parseFeedbackCategory } from "../app/lib/merchant-feedback";

describe("parseFeedbackCategory", () => {
  it("maps known categories", () => {
    expect(parseFeedbackCategory("ai_quality")).toBe("ai_quality");
    expect(parseFeedbackCategory("feature_request")).toBe("feature_request");
  });

  it("defaults unknown to general", () => {
    expect(parseFeedbackCategory("")).toBe("general");
    expect(parseFeedbackCategory("nope")).toBe("general");
  });
});
