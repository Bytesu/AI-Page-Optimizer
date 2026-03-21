# AI Page Optimizer (Shopify embedded app)

## 系统简介 / System Overview

**AI Page Optimizer** 是一个嵌入式 Shopify 应用，主要用于帮助电商商家利用 AI（OpenAI）自动生成、优化和分析商品页面内容，提升转化率和搜索排名。

**核心功能一览：**

| 功能模块 | 说明 |
|----------|------|
| **AI 商品描述生成** | 一键生成 3 个带转化评分的商品标题/描述变体，可编辑后直接保存至 Shopify |
| **批量优化** | 扫描最多 300 个商品，为页面健康度评分，批量用 AI 重写低分商品描述 |
| **竞品分析** | 抓取竞品 PDP 页面（Shopify / Amazon / AliExpress），AI 提取卖点并与自有商品对比 |
| **SEO / GEO 套件** | 生成 meta 标题、描述、多地区关键词、JSON-LD 结构化数据，并写入 Shopify 搜索列表字段 |
| **多语言输出** | 支持英语、简体中文、西班牙语、德语，各语言维护独立草稿和预览 |
| **数据分析** | 记录每次 AI 生成/保存事件，展示生成→保存转化漏斗及每日活动趋势，支持 CSV 导出 |
| **订阅与计费** | 三档订阅（Free / Pro / Advanced），通过 Stripe 计费，服务端功能门控 |
| **自动化集成** | 内容生成/更新后向 Zapier / Make 推送 Webhook，可对接邮件、Slack、社交媒体等 |
| **商家反馈** | 内置反馈表单，收集 Bug 报告、功能请求、AI 质量评价 |

**目标用户：** 在 Shopify 上运营的电商商家和代理机构，希望通过 AI 自动化提升商品页面质量，无需雇佣专业文案人员。

**技术架构：** React + Shopify Polaris（前端）、Remix + Node.js/Express（后端）、Prisma + SQLite（数据库）、OpenAI API（AI 生成）、Shopify Admin GraphQL API（商品数据读写）。

---

**Flow:** Dashboard → **Load Products** → product list → **Generate Content** → generator (AI input, **Generate 3 variations** with conversion scores and improvement tips, pick a version, edit, **Save to Shopify**). Admin GraphQL `productUpdate` updates the product description HTML built from structured fields.

**Competitors (phase 2):** Dashboard and **`/app/competitors`** — paste 1–3 public PDP URLs (Shopify storefronts, Amazon, AliExpress). The app fetches HTML with SSRF-safe rules, extracts text / JSON-LD / marketplace hints, then OpenAI returns selling points, a comparison vs your product, gaps, and actionable recommendations. Amazon and AliExpress often return thin HTML to servers; Shopify storefront URLs usually work best.

**Bulk / automation (phase 3):** **`/app/bulk-optimize`** scans up to `BULK_SCAN_MAX_PRODUCTS` (default 300) via Admin GraphQL pagination, assigns a **heuristic page-health score** (title + description depth + HTML structure — not real analytics), flags low scores, and lets you **select products** (or “all low scores”) to **regenerate structured PDP HTML** with `generateStructuredProductContent` and `productUpdate`. Each run caps at `BULK_OPTIMIZE_MAX_PER_RUN` (default 25). Jobs are stored in **`BulkOptimizationJob`** (Prisma); the **dashboard** shows the latest completed job in the last 7 days (in-app notification). **Cron:** `POST /cron/bulk-optimize` with header `Authorization: Bearer CRON_SECRET` and JSON `{ "shop": "store.myshopify.com", "maxProducts": 15, "onlyLowScore": true }` (requires an offline session for that shop). Optional **in-process** scheduler: set `ENABLE_INTERNAL_CRON=1` in production Express — see `.env.example`.

**SEO / GEO / AI discovery (phase 4):** On the **product generator**, **Generate SEO / GEO / AI sheets** calls `generateSeoGeoBundle` (`app/lib/seo-geo-ai.server.ts`): meta title & description, **per-region** localized keywords + suggested regional meta strings, **ChatGPT-style** and **Gemini-style** plain-text product cards, and a **JSON-LD** string for optional theme use. **Save** runs `productUpdate` with `seo` (Shopify search listing fields) and, when a bundle exists, **`metafieldsSet`** on `ai_page_optimizer.seo_geo_bundle` (type `json`). Shopify still has **one** SEO title/description per product; multi-region output is for Markets/hreflang workflows or manual use. Metafields are not visible on the storefront unless the theme reads them.

**Multi-language (phase 5):** The generator detects a default **output language** from **`shopLocales`** (primary / published) when possible, else **`Accept-Language`**. Merchants pick **English / 简体中文 / Español / Deutsch**; **Generate 3 variations** sends `outputLanguage` to `generateStructuredVariationSet` (`app/lib/ai-copy.server.ts` language block). Each language keeps **separate** drafts, variation cards, and **live preview**; **Save to Shopify** updates the product description from the **currently selected** language only. Bulk optimize still uses English (`outputLanguage: "en"`).

**Analytics & dashboard (phase 6):** **`/app/analytics`** loads **`AppAnalyticsEvent`** rows (Prisma) for the shop: **per-product** counts (generations, saves, errors for structured + SEO flows, bulk OK/err), a **summary** with **save-after-generate %** (structured saves ÷ successful structured generations — an in-app funnel, not storefront orders), and **recent events**. **Clicks, CTR, and real conversion** are shown as unavailable until you add storefront instrumentation (theme extension, web pixel, etc.). **`/app/analytics/export?days=30`** returns a **CSV** (UTF-8 BOM, capped at 25k rows). Events are written from `generator-action.server.ts`, **`bulk-optimize.server.ts`**, and use **`contextProductId`** on generator submits (`ProductGeneratorWorkbench`) so single-product actions roll up by product.

**Subscriptions & Stripe (phase 7):** Tiers are enforced server-side via **`getSubscriptionTierForShop`** (`app/lib/subscription.server.ts`) and **`planFeatures`** (`app/lib/subscription-plan.ts`). **Free** — English-only **basic** structured copy (single generation path, no CRO scores / 3-up). **Pro** — three scored variations, **SEO / GEO**, **multi-language**. **Advanced** — Pro plus **competitor analysis**, **bulk optimize**, and **`POST /cron/bulk-optimize`** automation. **`ShopBilling`** (Prisma) stores Stripe customer/subscription ids and effective tier; **`/webhooks/stripe`** updates it from **`checkout.session.completed`** and subscription events. **`/app/billing`** starts **Checkout** and the **Customer Portal**. Configure **`STRIPE_SECRET_KEY`**, **`STRIPE_WEBHOOK_SECRET`**, **`STRIPE_PRICE_PRO`**, **`STRIPE_PRICE_ADVANCED`**, and **`SHOPIFY_APP_URL`** (see `.env.example`). Development: **`SUBSCRIPTION_BYPASS=1`** unlocks Advanced without Stripe (never in production).

**Third-party automation (phase 8):** **`/app/integrations`** stores **`ShopIntegrationWebhook`** rows (HTTPS URLs per shop). On **content generated** (structured or SEO AI generation succeeds) and **content updated** (structured description or SEO saved to Shopify), the app **POSTs JSON** to each enabled endpoint (`app/lib/integration-webhooks.server.ts` + hooks in `generator-action.server.ts`). Payload includes **`event`**: `content.generated` | `content.updated`, **`shop`**, **`data.channel`** (`structured` | `seo`), **`data.productGid`**, and optional **`variationCount`**, **`regionCount`**, **`structuredMode`**, **`detail`**. Use **Zapier** (“Webhooks by Zapier” Catch Hook) or **Make** (Custom webhook) as the URL, then add **actions** in that tool: **Gmail / Send Email**, **Slack** or **Discord** (incoming webhook modules), **Twitter / X / LinkedIn / Facebook** via Zapier/Make social apps or Buffer. Optional **HMAC**: header **`x-ai-page-optimizer-signature: v1=<hex>`** = SHA-256 HMAC of the raw JSON body with your saved secret.

**Technical polish (phase 9):** **Prompts** in `ai-copy.server.ts` and `seo-geo-ai.server.ts` bias toward clearer benefits and SERP CTR without unsupported claims. **OpenAI** calls go through **`openai-guard.server.ts`** (per-shop rate limit + optional in-memory cache; env in `.env.example`) and **`openai-response.server.ts`** for consistent HTTP/JSON handling and **`app-log.server.ts`** logging. **Shopify** `productUpdate` responses use **`shopify-admin-response.ts`** with contextual warnings. **Prisma** adds **`ProductContentLocaleState`** (per shop / product / output language) and extra analytics indexes — run **`npm run setup`** after pull. **Tests:** `npm run test` (**Vitest**, `tests/*.test.ts`) covers subscription gating, output-language parsing, OpenAI guard, and GraphQL payload helpers.

**UI / UX (phase 10):** **Product generator** — CRO mode shows a **score meter**, **top-variation** callout, collapsible **improvement tips**, and correct **“Top score”** badge on the highest-scoring card (not always version 1). **Multi-language preview** uses a dedicated **preview language** control plus **Match editor language**; on **narrow viewports** the editor **stacks above** the preview (`useBreakpoints`). **Bulk optimize** adds **title search**, **Select all in list** (filtered rows), and a **stacked row layout** on small screens. **Analytics** adds **funnel-style bars** (structured generations vs saves) and an **activity-by-day** column chart (UTC), with **horizontal scroll** on wide tables.

**Beta & feedback (phase 11):** **`/app/feedback`** stores **`MerchantFeedback`** in the database (shop, topic, message, optional email). Nav **Feedback** + optional Dashboard **beta** banner when **`APP_BETA_BANNER=1`**. Optional **`FEEDBACK_EXTERNAL_URL`** links to a survey alongside the in-app form. **`docs/PROMPT_ITERATION.md`** describes how to turn real usage into prompt edits (`ai-copy`, `seo-geo-ai`, competitor flows). **`ROADMAP.md`** is the living priority list — triage using feedback categories and analytics errors. **Launch checklist (you run outside the repo):** create a **custom distribution** or **limited install link** in the Partner Dashboard, invite a short list of merchants, and monitor `MerchantFeedback` + `AppAnalyticsEvent` after each release.

**Setup:** add `OPENAI_API_KEY` to your environment (see `.env.example`). Scopes: `read_products`, `write_products`.

### Architecture (MVP)

| Layer | Choice |
|--------|--------|
| Frontend | **React** + **Shopify Polaris** + **App Bridge** (via Remix UI routes) |
| HTTP server (production) | **Node.js** + **Express** (`server.js` → Remix request handler) |
| App framework | **Remix** (SSR, loaders/actions = backend logic next to components) |
| Database | **SQLite** + **Prisma** (sessions + `BulkOptimizationJob` + `AppAnalyticsEvent` + `ShopBilling` + `ShopIntegrationWebhook` + `ProductContentLocaleState` + `MerchantFeedback`; swap datasource later if you move off SQLite) |
| AI | **OpenAI** (`gpt-4o-mini` by default, `OPENAI_MODEL` optional) |
| Shopify | **Admin GraphQL API** + **OAuth** (`@shopify/shopify-app-remix`) |

`npm run dev` still uses **Vite** + Shopify CLI. `npm run build` then **`npm start`** runs the Express server.

**Firebase:** not wired in this repo; for MVP+ you could replace Prisma session storage with a Firebase adapter or sync jobs only—say if you want that path next.

### Implementation checklist (7 steps)

How this repo maps to a typical build plan:

| Step | What to do | In this project |
|------|------------|-----------------|
| **1. Node + React app** | Install Node **≥ 20**, install deps, run the dev server | `package.json` — **Remix** + **React 18** + **Vite**. `npm install` → `npm run dev` (Shopify CLI + tunnel). Production: `npm run build` → `npm start` (**Express** + Remix in `server.js`). |
| **2. Shopify OAuth** | Register app, scopes, session storage, auth URLs | `app/shopify.server.ts` (`shopifyApp`, Prisma sessions), `app/routes/auth.*`, `shopify.app.toml` **scopes** (`read_products`, `write_products`), `prisma/schema.prisma` **Session** table. Run `npm run setup` for DB migrations. |
| **3. Fetch products** | Admin GraphQL `products` query, list UI | `app/lib/catalog-products.ts` (`fetchCatalogProducts`), loader in `app/routes/app.products._index.tsx`. Dashboard **Load Products** links here. |
| **4. AI generate endpoint** | Server route that calls OpenAI and returns structured JSON | `app/lib/ai-copy.server.ts` (`generateStructuredVariationSet`: 3 scored variations + rationale + headline/benefits/CTA tips; `generateStructuredProductContent` still available), `app/lib/parse-ai-json.ts`. Remix **`action`** intent `generateStructured` in `app/lib/generator-action.server.ts`. |
| **5. Build UI for generator** | Product context, form, version cards, editor, preview | `app/components/ProductGeneratorWorkbench.tsx` (scores, suggestions, **Use this version**), `StructuredLivePreview.tsx`, route `app/routes/app.products.$productId.tsx` (loader + **`action`**). |
| **6. Update product API** | `productUpdate` with new `descriptionHtml` | `handleGeneratorAction` intent `applyStructured` in `app/lib/generator-action.server.ts` + `app/lib/structured-to-html.ts` (HTML from structured fields). `app/lib/shopify-admin-response.ts` interprets GraphQL errors. |
| **7. Connect frontend + backend** | Submit forms to server, loading/errors | `useFetcher` in the workbench posts to **`/app/products/:id`** (same URL as the page). Set **`OPENAI_API_KEY`** (and optional **`OPENAI_MODEL`**) where `shopify app dev` / production inject env vars. |

**Minimal commands:** `npm install` → `npm run setup` → `shopify app dev` (links app, OAuth, env). See **Quick start** below for Partner account and dev store.

---

# Shopify App Template - Remix

> [!NOTE]
> **Remix is now React Router.** As of [React Router v7](https://remix.run/blog/merging-remix-and-react-router), Remix and React Router have merged.
> 
> For new projects, use the **[Shopify App Template - React Router](https://github.com/Shopify/shopify-app-template-react-router)** instead.
> 
> To migrate your existing Remix app, follow the **[migration guide](https://github.com/Shopify/shopify-app-template-react-router/wiki/Upgrading-from-Remix)**.

This is a template for building a [Shopify app](https://shopify.dev/docs/apps/getting-started) using the [Remix](https://remix.run) framework.

Rather than cloning this repo, you can use your preferred package manager and the Shopify CLI with [these steps](https://shopify.dev/docs/apps/getting-started/create).

Visit the [`shopify.dev` documentation](https://shopify.dev/docs/api/shopify-app-remix) for more details on the Remix app package.

## Quick start

### Prerequisites

Before you begin, you'll need the following:

1. **Node.js**: [Download and install](https://nodejs.org/en/download/) it if you haven't already.
2. **Shopify Partner Account**: [Create an account](https://partners.shopify.com/signup) if you don't have one.
3. **Test Store**: Set up either a [development store](https://help.shopify.com/en/partners/dashboard/development-stores#create-a-development-store) or a [Shopify Plus sandbox store](https://help.shopify.com/en/partners/dashboard/managing-stores/plus-sandbox-store) for testing your app.
4. **Shopify CLI**: [Download and install](https://shopify.dev/docs/apps/tools/cli/getting-started) it if you haven't already.
```shell
npm install -g @shopify/cli@latest
```

### Setup

```shell
shopify app init --template=https://github.com/Shopify/shopify-app-template-remix
```

### Local Development

```shell
shopify app dev
```



Local development is powered by [the Shopify CLI](https://shopify.dev/docs/apps/tools/cli). It logs into your partners account, connects to an app, provides environment variables, updates remote config, creates a tunnel and provides commands to generate extensions.

### Authenticating and querying data

To authenticate and query data you can use the `shopify` const that is exported from `/app/shopify.server.js`:

```js
export async function loader({ request }) {
  const { admin } = await shopify.authenticate.admin(request);

  const response = await admin.graphql(`
    {
      products(first: 25) {
        nodes {
          title
          description
        }
      }
    }`);

  const {
    data: {
      products: { nodes },
    },
  } = await response.json();

  return nodes;
}
```

This template comes preconfigured with examples of:

1. Setting up your Shopify app in [/app/shopify.server.ts](https://github.com/Shopify/shopify-app-template-remix/blob/main/app/shopify.server.ts)
2. Querying data using Graphql. Please see: [/app/routes/app.\_index.tsx](https://github.com/Shopify/shopify-app-template-remix/blob/main/app/routes/app._index.tsx).
3. Responding to webhooks in individual files such as [/app/routes/webhooks.app.uninstalled.tsx](https://github.com/Shopify/shopify-app-template-remix/blob/main/app/routes/webhooks.app.uninstalled.tsx) and [/app/routes/webhooks.app.scopes_update.tsx](https://github.com/Shopify/shopify-app-template-remix/blob/main/app/routes/webhooks.app.scopes_update.tsx)

Please read the [documentation for @shopify/shopify-app-remix](https://www.npmjs.com/package/@shopify/shopify-app-remix#authenticating-admin-requests) to understand what other API's are available.

## Deployment

### Application Storage

This template uses [Prisma](https://www.prisma.io/) to store session data, by default using an [SQLite](https://www.sqlite.org/index.html) database.
The database is defined as a Prisma schema in `prisma/schema.prisma`.

This use of SQLite works in production if your app runs as a single instance.
The database that works best for you depends on the data your app needs and how it is queried.
You can run your database of choice on a server yourself or host it with a SaaS company.
Here's a short list of databases providers that provide a free tier to get started:

| Database   | Type             | Hosters                                                                                                                                                                                                                               |
| ---------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MySQL      | SQL              | [Digital Ocean](https://www.digitalocean.com/products/managed-databases-mysql), [Planet Scale](https://planetscale.com/), [Amazon Aurora](https://aws.amazon.com/rds/aurora/), [Google Cloud SQL](https://cloud.google.com/sql/docs/mysql) |
| PostgreSQL | SQL              | [Digital Ocean](https://www.digitalocean.com/products/managed-databases-postgresql), [Amazon Aurora](https://aws.amazon.com/rds/aurora/), [Google Cloud SQL](https://cloud.google.com/sql/docs/postgres)                                   |
| Redis      | Key-value        | [Digital Ocean](https://www.digitalocean.com/products/managed-databases-redis), [Amazon MemoryDB](https://aws.amazon.com/memorydb/)                                                                                                        |
| MongoDB    | NoSQL / Document | [Digital Ocean](https://www.digitalocean.com/products/managed-databases-mongodb), [MongoDB Atlas](https://www.mongodb.com/atlas/database)                                                                                                  |

To use one of these, you can use a different [datasource provider](https://www.prisma.io/docs/reference/api-reference/prisma-schema-reference#datasource) in your `schema.prisma` file, or a different [SessionStorage adapter package](https://github.com/Shopify/shopify-api-js/blob/main/packages/shopify-api/docs/guides/session-storage.md).

### Build

Remix handles building the app for you, by running the command below with the package manager of your choice:

Using yarn:

```shell
yarn build
```

Using npm:

```shell
npm run build
```

Using pnpm:

```shell
pnpm run build
```

## Hosting

When you're ready to set up your app in production, you can follow [our deployment documentation](https://shopify.dev/docs/apps/deployment/web) to host your app on a cloud provider like [Heroku](https://www.heroku.com/) or [Fly.io](https://fly.io/).

When you reach the step for [setting up environment variables](https://shopify.dev/docs/apps/deployment/web#set-env-vars), you also need to set the variable `NODE_ENV=production`.

### Hosting on Vercel

Using the Vercel Preset is recommended when hosting your Shopify Remix app on Vercel. You'll also want to ensure imports that would normally come from `@remix-run/node` are imported from `@vercel/remix` instead. Learn more about hosting Remix apps on Vercel [here](https://vercel.com/docs/frameworks/remix).

```diff
// vite.config.ts
import { vitePlugin as remix } from "@remix-run/dev";
import { defineConfig, type UserConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";
+ import { vercelPreset } from '@vercel/remix/vite';

installGlobals();

export default defineConfig({
  plugins: [
    remix({
      ignoredRouteFiles: ["**/.*"],
+     presets: [vercelPreset()],
    }),
    tsconfigPaths(),
  ],
});
```

## Troubleshooting

### Database tables don't exist

If you get this error:

```
The table `main.Session` does not exist in the current database.
```

You need to create the database for Prisma. Run the `setup` script in `package.json` using your preferred package manager.

### Navigating/redirecting breaks an embedded app

Embedded Shopify apps must maintain the user session, which can be tricky inside an iFrame. To avoid issues:

1. Use `Link` from `@remix-run/react` or `@shopify/polaris`. Do not use `<a>`.
2. Use the `redirect` helper returned from `authenticate.admin`. Do not use `redirect` from `@remix-run/node`
3. Use `useSubmit` or `<Form/>` from `@remix-run/react`. Do not use a lowercase `<form/>`.

This only applies if your app is embedded, which it will be by default.

### Non Embedded

Shopify apps are best when they are embedded in the Shopify Admin, which is how this template is configured. If you have a reason to not embed your app please make the following changes:

1. Ensure `embedded = false` is set in [shopify.app.toml`](./shopify.app.toml). [Docs here](https://shopify.dev/docs/apps/build/cli-for-apps/app-configuration#global).
2. Pass `isEmbeddedApp: false` to `shopifyApp()` in `./app/shopify.server.js|ts`.
3. Change the `isEmbeddedApp` prop to `isEmbeddedApp={false}` for the `AppProvider` in `/app/routes/app.jsx|tsx`.
4. Remove the `@shopify/app-bridge-react` dependency from [package.json](./package.json) and `vite.config.ts|js`.
5. Remove anything imported from `@shopify/app-bridge-react`.  For example: `NavMenu`, `TitleBar` and `useAppBridge`.

### OAuth goes into a loop when I change my app's scopes

If you change your app's scopes and authentication goes into a loop and fails with a message from Shopify that it tried too many times, you might have forgotten to update your scopes with Shopify.
To do that, you can run the `deploy` CLI command.

Using yarn:

```shell
yarn deploy
```

Using npm:

```shell
npm run deploy
```

Using pnpm:

```shell
pnpm run deploy
```

### My shop-specific webhook subscriptions aren't updated

If you are registering webhooks in the `afterAuth` hook, using `shopify.registerWebhooks`, you may find that your subscriptions aren't being updated.  

Instead of using the `afterAuth` hook, the recommended approach is to declare app-specific webhooks in the `shopify.app.toml` file.  This approach is easier since Shopify will automatically update changes to webhook subscriptions every time you run `deploy` (e.g: `npm run deploy`).  Please read these guides to understand more:

1. [app-specific vs shop-specific webhooks](https://shopify.dev/docs/apps/build/webhooks/subscribe#app-specific-subscriptions)
2. [Create a subscription tutorial](https://shopify.dev/docs/apps/build/webhooks/subscribe/get-started?framework=remix&deliveryMethod=https)

If you do need shop-specific webhooks, please keep in mind that the package calls `afterAuth` in 2 scenarios:

- After installing the app
- When an access token expires

During normal development, the app won't need to re-authenticate most of the time, so shop-specific subscriptions aren't updated. To force your app to update the subscriptions, you can uninstall and reinstall it in your development store. That will force the OAuth process and call the `afterAuth` hook.

### Admin created webhook failing HMAC validation

Webhooks subscriptions created in the [Shopify admin](https://help.shopify.com/en/manual/orders/notifications/webhooks) will fail HMAC validation. This is because the webhook payload is not signed with your app's secret key.  There are 2 solutions:

1. Use [app-specific webhooks](https://shopify.dev/docs/apps/build/webhooks/subscribe#app-specific-subscriptions) defined in your toml file instead (recommended)
2. Create [webhook subscriptions](https://shopify.dev/docs/api/shopify-app-remix/v1/guide-webhooks) using the `shopifyApp` object.

Test your webhooks with the [Shopify CLI](https://shopify.dev/docs/apps/tools/cli/commands#webhook-trigger) or by triggering events manually in the Shopify admin(e.g. Updating the product title to trigger a `PRODUCTS_UPDATE`).

### Incorrect GraphQL Hints

By default the [graphql.vscode-graphql](https://marketplace.visualstudio.com/items?itemName=GraphQL.vscode-graphql) extension for VS Code will assume that GraphQL queries or mutations are for the [Shopify Admin API](https://shopify.dev/docs/api/admin). This is a sensible default, but it may not be true if:

1. You use another Shopify API such as the storefront API.
2. You use a third party GraphQL API.

in this situation, please update the [.graphqlrc.ts](https://github.com/Shopify/shopify-app-template-remix/blob/main/.graphqlrc.ts) config.

### First parameter has member 'readable' that is not a ReadableStream.

See [hosting on Vercel](#hosting-on-vercel).

### Admin object undefined on webhook events triggered by the CLI

When you trigger a webhook event using the Shopify CLI, the `admin` object will be `undefined`. This is because the CLI triggers an event with a valid, but non-existent, shop. The `admin` object is only available when the webhook is triggered by a shop that has installed the app.

Webhooks triggered by the CLI are intended for initial experimentation testing of your webhook configuration. For more information on how to test your webhooks, see the [Shopify CLI documentation](https://shopify.dev/docs/apps/tools/cli/commands#webhook-trigger).

### Using Defer & await for streaming responses

To test [streaming using defer/await](https://remix.run/docs/en/main/guides/streaming) during local development you'll need to use the Shopify CLI slightly differently:

1. First setup ngrok: https://ngrok.com/product/secure-tunnels
2. Create an ngrok tunnel on port 8080: `ngrok http 8080`.
3. Copy the forwarding address. This should be something like: `https://f355-2607-fea8-bb5c-8700-7972-d2b5-3f2b-94ab.ngrok-free.app`
4. In a separate terminal run `yarn shopify app dev --tunnel-url=TUNNEL_URL:8080` replacing `TUNNEL_URL` for the address you copied in step 3.

By default the CLI uses a cloudflare tunnel. Unfortunately it cloudflare tunnels wait for the Response stream to finish, then sends one chunk.

This will not affect production, since tunnels are only for local development.

### Using MongoDB and Prisma

By default this template uses SQLlite as the database. It is recommended to move to a persisted database for production. If you choose to use MongoDB, you will need to make some modifications to the schema and prisma configuration. For more information please see the [Prisma MongoDB documentation](https://www.prisma.io/docs/orm/overview/databases/mongodb).

Alternatively you can use a MongDB database directly with the [MongoDB session storage adapter](https://github.com/Shopify/shopify-app-js/tree/main/packages/apps/session-storage/shopify-app-session-storage-mongodb).

#### Mapping the id field

In MongoDB, an ID must be a single field that defines an @id attribute and a @map("\_id") attribute.
The prisma adapter expects the ID field to be the ID of the session, and not the \_id field of the document.

To make this work you can add a new field to the schema that maps the \_id field to the id field. For more information see the [Prisma documentation](https://www.prisma.io/docs/orm/prisma-schema/data-model/models#defining-an-id-field)

```prisma
model Session {
  session_id  String    @id @default(auto()) @map("_id") @db.ObjectId
  id          String    @unique
...
}
```

#### Error: The "mongodb" provider is not supported with this command

MongoDB does not support the [prisma migrate](https://www.prisma.io/docs/orm/prisma-migrate/understanding-prisma-migrate/overview) command. Instead, you can use the [prisma db push](https://www.prisma.io/docs/orm/reference/prisma-cli-reference#db-push) command and update the `shopify.web.toml` file with the following commands. If you are using MongoDB please see the [Prisma documentation](https://www.prisma.io/docs/orm/overview/databases/mongodb) for more information.

```toml
[commands]
predev = "npx prisma generate && npx prisma db push"
dev = "npm exec remix vite:dev"
```

#### Prisma needs to perform transactions, which requires your mongodb server to be run as a replica set

See the [Prisma documentation](https://www.prisma.io/docs/getting-started/setup-prisma/start-from-scratch/mongodb/connect-your-database-node-mongodb) for connecting to a MongoDB database.

### I want to use Polaris v13.0.0 or higher

Currently, this template is set up to work on node v18.20 or higher. However, `@shopify/polaris` is limited to v12 because v13 can only run on node v20+.

You don't have to make any changes to the code in order to be able to upgrade Polaris to v13, but you'll need to do the following:

- Upgrade your node version to v20.10 or higher.
- Update your `Dockerfile` to pull `FROM node:20-alpine` instead of `node:18-alpine`

### "nbf" claim timestamp check failed

This error will occur of the `nbf` claim timestamp check failed. This is because the JWT token is expired.
If you  are consistently getting this error, it could be that the clock on your machine is not in sync with the server.

To fix this ensure you have enabled `Set time and date automatically` in the `Date and Time` settings on your computer.

## Benefits

Shopify apps are built on a variety of Shopify tools to create a great merchant experience.

<!-- TODO: Uncomment this after we've updated the docs -->
<!-- The [create an app](https://shopify.dev/docs/apps/getting-started/create) tutorial in our developer documentation will guide you through creating a Shopify app using this template. -->

The Remix app template comes with the following out-of-the-box functionality:

- [OAuth](https://github.com/Shopify/shopify-app-js/tree/main/packages/shopify-app-remix#authenticating-admin-requests): Installing the app and granting permissions
- [GraphQL Admin API](https://github.com/Shopify/shopify-app-js/tree/main/packages/shopify-app-remix#using-the-shopify-admin-graphql-api): Querying or mutating Shopify admin data
- [Webhooks](https://github.com/Shopify/shopify-app-js/tree/main/packages/shopify-app-remix#authenticating-webhook-requests): Callbacks sent by Shopify when certain events occur
- [AppBridge](https://shopify.dev/docs/api/app-bridge): This template uses the next generation of the Shopify App Bridge library which works in unison with previous versions.
- [Polaris](https://polaris.shopify.com/): Design system that enables apps to create Shopify-like experiences

## Tech Stack

This template uses [Remix](https://remix.run). The following Shopify tools are also included to ease app development:

- [Shopify App Remix](https://shopify.dev/docs/api/shopify-app-remix) provides authentication and methods for interacting with Shopify APIs.
- [Shopify App Bridge](https://shopify.dev/docs/apps/tools/app-bridge) allows your app to seamlessly integrate your app within Shopify's Admin.
- [Polaris React](https://polaris.shopify.com/) is a powerful design system and component library that helps developers build high quality, consistent experiences for Shopify merchants.
- [Webhooks](https://github.com/Shopify/shopify-app-js/tree/main/packages/shopify-app-remix#authenticating-webhook-requests): Callbacks sent by Shopify when certain events occur
- [Polaris](https://polaris.shopify.com/): Design system that enables apps to create Shopify-like experiences

## Resources

- [Remix Docs](https://remix.run/docs/en/v1)
- [Shopify App Remix](https://shopify.dev/docs/api/shopify-app-remix)
- [Introduction to Shopify apps](https://shopify.dev/docs/apps/getting-started)
- [App authentication](https://shopify.dev/docs/apps/auth)
- [Shopify CLI](https://shopify.dev/docs/apps/tools/cli)
- [App extensions](https://shopify.dev/docs/apps/app-extensions/list)
- [Shopify Functions](https://shopify.dev/docs/api/functions)
- [Getting started with internationalizing your app](https://shopify.dev/docs/apps/best-practices/internationalization/getting-started)
