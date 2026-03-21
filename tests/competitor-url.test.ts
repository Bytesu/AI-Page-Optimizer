import { describe, it, expect } from "vitest";
import { assertSafeHttpUrl } from "../app/lib/competitor-url.server";

describe("assertSafeHttpUrl", () => {
  it("accepts valid HTTPS URL", () => {
    expect(assertSafeHttpUrl("https://example.com/products")).toBe(
      "https://example.com/products",
    );
  });

  it("accepts valid HTTP URL", () => {
    expect(assertSafeHttpUrl("http://example.com/")).toBe(
      "http://example.com/",
    );
  });

  it("rejects non-HTTP schemes", () => {
    expect(() => assertSafeHttpUrl("ftp://example.com")).toThrow(
      /Only http and https/,
    );
    expect(() => assertSafeHttpUrl("javascript:alert(1)")).toThrow();
  });

  it("rejects URLs with credentials", () => {
    expect(() => assertSafeHttpUrl("https://user:pass@example.com")).toThrow(
      /credentials/,
    );
  });

  it("rejects non-standard ports", () => {
    expect(() => assertSafeHttpUrl("https://example.com:8080")).toThrow(
      /ports 80 and 443/,
    );
  });

  it("rejects localhost / private IPs (SSRF)", () => {
    expect(() => assertSafeHttpUrl("http://localhost")).toThrow(
      /not allowed/,
    );
    expect(() => assertSafeHttpUrl("http://127.0.0.1")).toThrow(
      /not allowed/,
    );
    expect(() => assertSafeHttpUrl("http://10.0.0.1")).toThrow(
      /not allowed/,
    );
    expect(() => assertSafeHttpUrl("http://192.168.1.1")).toThrow(
      /not allowed/,
    );
    expect(() => assertSafeHttpUrl("http://172.16.0.1")).toThrow(
      /not allowed/,
    );
    expect(() => assertSafeHttpUrl("http://169.254.169.254")).toThrow(
      /not allowed/,
    );
  });

  it("rejects internal hostnames", () => {
    expect(() =>
      assertSafeHttpUrl("http://metadata.google.internal"),
    ).toThrow(/not allowed/);
  });

  it("rejects invalid URLs", () => {
    expect(() => assertSafeHttpUrl("not-a-url")).toThrow(/Invalid URL/);
  });

  it("trims whitespace", () => {
    expect(assertSafeHttpUrl("  https://example.com  ")).toBe(
      "https://example.com/",
    );
  });
});
