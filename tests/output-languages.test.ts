import { describe, it, expect } from "vitest";
import { parseOutputLang } from "../app/lib/output-languages";

describe("parseOutputLang", () => {
  it("maps zh variants", () => {
    expect(parseOutputLang("zh")).toBe("zh");
    expect(parseOutputLang("zh-CN")).toBe("zh");
    expect(parseOutputLang("cn")).toBe("zh");
  });

  it("defaults unknown to en", () => {
    expect(parseOutputLang("")).toBe("en");
    expect(parseOutputLang("fr")).toBe("en");
  });
});
