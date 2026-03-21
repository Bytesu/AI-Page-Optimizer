/**
 * Production HTTP server: Express serves static Remix client assets and
 * delegates all routes to Remix (loaders/actions = your Node backend).
 */
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequestHandler } from "@remix-run/express";
import compression from "compression";
import express from "express";
import morgan from "morgan";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const BUILD_SERVER = path.join(__dirname, "build", "server", "index.js");

async function main() {
  const build = await import(pathToFileURL(BUILD_SERVER).href);
  const app = express();

  app.disable("x-powered-by");
  if (process.env.TRUST_PROXY === "1") {
    app.set("trust proxy", 1);
  }

  app.use(compression());
  app.use(
    build.publicPath,
    express.static(build.assetsBuildDirectory, {
      immutable: true,
      maxAge: "1y",
    }),
  );
  app.use(express.static("public", { maxAge: "1h" }));
  app.use(morgan("tiny"));

  app.all(
    "*",
    createRequestHandler({
      build,
      mode: process.env.NODE_ENV ?? "production",
    }),
  );

  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST;
  const server = host
    ? app.listen(port, host, onListen)
    : app.listen(port, onListen);

  function onListen() {
    const addr = server.address();
    const where =
      typeof addr === "object" && addr
        ? `http://${addr.address === "::" ? "localhost" : addr.address}:${addr.port}`
        : `port ${port}`;
    console.log(`[express+remix] listening on ${where}`);
    void startOptionalBulkCron();
  }

  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.once(signal, () => server.close(console.error));
  }
}

/**
 * When ENABLE_INTERNAL_CRON=1, POSTs to /cron/bulk-optimize on a schedule.
 * Requires CRON_SECRET, CRON_BULK_SHOP, and a public SHOPIFY_APP_URL the server can reach.
 */
async function startOptionalBulkCron() {
  if (process.env.ENABLE_INTERNAL_CRON !== "1") return;
  const secret = process.env.CRON_SECRET?.trim();
  const shop = process.env.CRON_BULK_SHOP?.trim();
  const schedule = process.env.CRON_BULK_SCHEDULE?.trim() || "0 4 * * *";
  const base = process.env.SHOPIFY_APP_URL?.replace(/\/$/, "") || "";
  if (!secret || !shop || !base) {
    console.warn(
      "[cron] ENABLE_INTERNAL_CRON=1 but CRON_SECRET, CRON_BULK_SHOP, or SHOPIFY_APP_URL missing — skipping internal scheduler",
    );
    return;
  }
  try {
    const { default: cron } = await import("node-cron");
    cron.schedule(schedule, async () => {
      try {
        const url = `${base}/cron/bulk-optimize`;
        const res = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${secret}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            shop,
            maxProducts: Number(process.env.CRON_BULK_MAX_PRODUCTS) || 15,
            onlyLowScore: process.env.CRON_BULK_ONLY_LOW !== "0",
          }),
        });
        const text = await res.text();
        console.log(`[cron] bulk-optimize ${res.status} ${text.slice(0, 180)}`);
      } catch (e) {
        console.error("[cron] bulk-optimize request failed", e);
      }
    });
    console.log(`[cron] internal bulk-optimize scheduled (${schedule}) shop=${shop}`);
  } catch (e) {
    console.error("[cron] failed to load node-cron", e);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
