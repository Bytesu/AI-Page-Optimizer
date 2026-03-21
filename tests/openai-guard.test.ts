import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  buildOpenAiCacheKey,
  consumeOpenAiRateLimit,
  getOpenAiCacheJson,
  resetOpenAiGuardForTests,
  setOpenAiCacheJson,
} from "../app/lib/openai-guard.server";

describe("openai-guard", () => {
  const prevLimit = process.env.OPENAI_RATE_LIMIT_PER_MINUTE;
  const prevTtl = process.env.OPENAI_CACHE_TTL_MS;
  const prevDisable = process.env.OPENAI_DISABLE_CACHE;

  beforeEach(() => {
    resetOpenAiGuardForTests();
    process.env.OPENAI_RATE_LIMIT_PER_MINUTE = "5";
    process.env.OPENAI_CACHE_TTL_MS = "60000";
    delete process.env.OPENAI_DISABLE_CACHE;
  });

  afterEach(() => {
    resetOpenAiGuardForTests();
    if (prevLimit === undefined) delete process.env.OPENAI_RATE_LIMIT_PER_MINUTE;
    else process.env.OPENAI_RATE_LIMIT_PER_MINUTE = prevLimit;
    if (prevTtl === undefined) delete process.env.OPENAI_CACHE_TTL_MS;
    else process.env.OPENAI_CACHE_TTL_MS = prevTtl;
    if (prevDisable === undefined) delete process.env.OPENAI_DISABLE_CACHE;
    else process.env.OPENAI_DISABLE_CACHE = prevDisable;
  });

  it("rate limits per key", () => {
    const k = "test-shop.myshopify.com";
    for (let i = 0; i < 5; i++) consumeOpenAiRateLimit(k);
    expect(() => consumeOpenAiRateLimit(k)).toThrow(/Too many AI requests/);
  });

  it("caches JSON round-trip", () => {
    const key = buildOpenAiCacheKey("op", { a: "1", b: "2" });
    expect(getOpenAiCacheJson<{ x: number }>(key)).toBeUndefined();
    setOpenAiCacheJson(key, { x: 42 });
    expect(getOpenAiCacheJson<{ x: number }>(key)).toEqual({ x: 42 });
  });
});
