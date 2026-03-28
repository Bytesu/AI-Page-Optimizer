# Roadmap (prioritized backlog)

Edit this file to reflect what you’ll build next. **Phase 11** feedback and analytics should inform moves between columns.

## Now (this sprint)

- [x] Admin export for `MerchantFeedback` CSV in-app
- [x] Unit tests for core pure-function modules (parse-ai-json, structured-to-html, product-page-health, competitor-url, structured-draft)

## Next

- [ ] …

## Later / ideas

- [ ] Storefront CTR / conversion instrumentation (theme extension or web pixel)
- [ ] Redis-backed OpenAI cache for multi-instance hosting
- [ ] A/B or variant publish workflow for structured copy

## Done (archive highlights)

- Core generator, bulk optimize, SEO/GEO bundle, billing, integrations webhooks, analytics + charts, feedback page (see README phases).

---

**Triage tips**

1. Count `MerchantFeedback` by `category` (`feature_request`, `ai_quality`, `bugs`).
2. Cross-check `AppAnalyticsEvent` kinds for pain points (high `*_ERR` rates).
3. Keep “Now” to 1–3 items so beta feedback turns into shipped changes quickly.
