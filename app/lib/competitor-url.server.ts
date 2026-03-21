import { isIPv4 } from "node:net";

function isPrivateOrRestrictedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h === "0.0.0.0" || h === "::1") return true;
  if (h.endsWith(".localhost") || h.endsWith(".local")) return true;
  if (h === "metadata.google.internal" || h.endsWith(".internal")) return true;

  if (isIPv4(hostname)) {
    const p = hostname.split(".").map((x) => Number.parseInt(x, 10));
    if (p[0] === 10) return true;
    if (p[0] === 127) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 0) return true;
    return false;
  }

  if (hostname.includes(":")) {
    const norm = hostname.toLowerCase();
    if (norm.startsWith("fe80:") || norm.startsWith("fc") || norm.startsWith("fd")) return true;
  }

  return false;
}

/**
 * Validates URL for server-side fetch (SSRF mitigation: scheme, host, standard ports).
 * @throws Error with message for user-facing errors
 */
export function assertSafeHttpUrl(urlString: string): string {
  let u: URL;
  try {
    u = new URL(urlString.trim());
  } catch {
    throw new Error("Invalid URL.");
  }

  if (u.username || u.password) {
    throw new Error("URLs with credentials are not allowed.");
  }

  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("Only http and https URLs are allowed.");
  }

  const defaultPort = u.protocol === "https:" ? "443" : "80";
  const port = u.port || defaultPort;
  if (port !== "80" && port !== "443") {
    throw new Error("Only ports 80 and 443 are allowed.");
  }

  if (isPrivateOrRestrictedHostname(u.hostname)) {
    throw new Error("This URL host is not allowed.");
  }

  return u.href;
}
