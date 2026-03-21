# Prompt iteration (from merchant feedback)

Use this checklist when refining AI output after real merchant usage.

## Where prompts live

| Flow | File | What to tune |
|------|------|----------------|
| Structured single + 3 variations | `app/lib/ai-copy.server.ts` | `STRUCTURED_COPYWRITER_SYSTEM`, `STRUCTURED_VARIATIONS_SYSTEM`, language blocks, schema hints |
| SEO / GEO bundle | `app/lib/seo-geo-ai.server.ts` | `SYSTEM` user payload keys |
| Competitors | `app/lib/competitor-ai.server.ts` | System + user message assembly |

JSON response shapes are parsed in the same files (or `parse-ai-json.ts`). Changing keys requires code changes.

## What to log when you change something

1. **Date** — short note in git commit message, e.g. `prompt: tighten CTA rules for DE locale`.
2. **Trigger** — link or quote from `MerchantFeedback` (category `ai_quality`) or internal ticket.
3. **Hypothesis** — e.g. “Reduce generic superlatives in headlines.”
4. **Rollback** — keep prior prompt in a comment block or revert commit if metrics worsen.

## Safe iteration habits

- Prefer **one variable at a time** (e.g. only the variations system string, or only temperature in the OpenAI call).
- Watch **non-English** outputs if you touch language instructions in `ai-copy.server.ts`.
- **Temperature** is set per call; lower = more deterministic (see each `fetch` body).
- Run **`npm run build`** after edits; optional manual test on a dev store product.

## Feedback → prompt workflow

1. Export or review `MerchantFeedback` rows (`npx prisma studio` or SQL).
2. Cluster themes (e.g. “CTAs too long”, “SEO title not localized”).
3. Update the smallest prompt slice that addresses the theme.
4. Ship to beta shops; repeat.
