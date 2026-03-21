import { describe, it, expect } from "vitest";
import { parseModelJsonObject } from "../app/lib/parse-ai-json";

describe("parseModelJsonObject", () => {
  it("parses plain JSON object", () => {
    const result = parseModelJsonObject('{"headline":"Hello"}');
    expect(result).toEqual({ headline: "Hello" });
  });

  it("strips ```json fences", () => {
    const result = parseModelJsonObject('```json\n{"a":1}\n```');
    expect(result).toEqual({ a: 1 });
  });

  it("strips ``` fences without language tag", () => {
    const result = parseModelJsonObject('```\n{"b":2}\n```');
    expect(result).toEqual({ b: 2 });
  });

  it("extracts outermost braces when model adds extra text", () => {
    const result = parseModelJsonObject('Here is the result: {"key":"val"} end');
    expect(result).toEqual({ key: "val" });
  });

  it("throws on array root", () => {
    expect(() => parseModelJsonObject("[1,2,3]")).toThrow(/object/i);
  });

  it("throws on non-JSON string", () => {
    expect(() => parseModelJsonObject("not json at all")).toThrow(
      /Could not parse AI JSON/,
    );
  });

  it("throws on empty string", () => {
    expect(() => parseModelJsonObject("")).toThrow();
  });

  it("handles whitespace-padded input", () => {
    const result = parseModelJsonObject('  \n  {"x": "y"}  \n  ');
    expect(result).toEqual({ x: "y" });
  });
});
