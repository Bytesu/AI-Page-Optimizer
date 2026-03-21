import { createHash } from "node:crypto";
import { logDebug } from "./app-log.server";

const WINDOW_MS = 60_000;

function rateLimitPerMinute(): number {
  const n = Number(process.env.OPENAI_RATE_LIMIT_PER_MINUTE);
  if (Number.isFinite(n) && n >= 5 && n <= 500) return Math.floor(n);
  return 45;
}

function cacheTtlMs(): number {
  const n = Number(process.env.OPENAI_CACHE_TTL_MS);
  if (Number.isFinite(n) && n >= 0 && n <= 3_600_000) return Math.floor(n);
  return 300_000;
}

function cacheMaxEntries(): number {
  const n = Number(process.env.OPENAI_CACHE_MAX_ENTRIES);
  if (Number.isFinite(n) && n >= 10 && n <= 5_000) return Math.floor(n);
  return 200;
}

function cacheDisabled(): boolean {
  return process.env.OPENAI_DISABLE_CACHE === "1";
}

const buckets = new Map<string, number[]>();
const cache = new Map<string, { expires: number; payload: string }>();

function pruneBucket(key: string, now: number): void {
  const arr = buckets.get(key);
  if (!arr) return;
  const cutoff = now - WINDOW_MS;
  while (arr.length > 0 && arr[0]! < cutoff) arr.shift();
  if (arr.length === 0) buckets.delete(key);
}

/**
 * Per-key sliding window (default: shop domain). Throws a merchant-safe Error when exceeded.
 */
export function consumeOpenAiRateLimit(rateLimitKey: string): void {
  const key = rateLimitKey.trim() || "_global";
  const now = Date.now();
  const limit = rateLimitPerMinute();
  pruneBucket(key, now);
  const arr = buckets.get(key) ?? [];
  if (arr.length >= limit) {
    throw new Error(
      `Too many AI requests right now. Please wait a minute and try again. (limit ${limit}/min)`,
    );
  }
  arr.push(now);
  buckets.set(key, arr);
}

export function buildOpenAiCacheKey(operation: string, parts: Record<string, string>): string {
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
  const stable = JSON.stringify({ op: operation, model, ...parts });
  return createHash("sha256").update(stable, "utf8").digest("hex");
}

export function getOpenAiCacheJson<T>(cacheKey: string): T | undefined {
  if (cacheDisabled()) return undefined;
  const ttl = cacheTtlMs();
  if (ttl <= 0) return undefined;
  const row = cache.get(cacheKey);
  if (!row || row.expires <= Date.now()) {
    if (row) cache.delete(cacheKey);
    return undefined;
  }
  try {
    logDebug("openai.cache", "hit", { cacheKey: cacheKey.slice(0, 16) });
    return JSON.parse(row.payload) as T;
  } catch {
    return undefined;
  }
}

export function setOpenAiCacheJson(cacheKey: string, value: unknown): void {
  if (cacheDisabled()) return;
  const ttl = cacheTtlMs();
  if (ttl <= 0) return;
  const max = cacheMaxEntries();
  while (cache.size >= max) {
    const first = cache.keys().next().value as string | undefined;
    if (!first) break;
    cache.delete(first);
  }
  cache.set(cacheKey, {
    expires: Date.now() + ttl,
    payload: JSON.stringify(value),
  });
}

/** Test helper — clears in-memory rate limit + cache state. */
export function resetOpenAiGuardForTests(): void {
  buckets.clear();
  cache.clear();
}
