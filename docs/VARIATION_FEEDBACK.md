# Variation Feedback System Implementation

## Overview

This is a **competitive differentiation feature** that collects real user feedback on generated product content variations. This data is essential for:

1. **Data-driven iteration** — Improve AI prompts based on what merchants say actually works
2. **Transparency** — Show merchants their content quality score (e.g., "78% of merchants rated your generated content as good")
3. **Competitive advantage** — No competitor has this closed-loop feedback system

## How It Works

### Flow

```
User Generate & Saves
  ↓
VariationFeedback record created (savedAt, variationIndex recorded)
  ↓
[3 days later]
  ↓
Automated email to merchant:
  "Did the generated content work for your product?"
  [Works Great] [So-so] [Didn't Work]
  ↓
Merchant clicks button
  ↓
Rating recorded in VariationFeedback.rating
  ↓
Displayed on Analytics Dashboard
  ↓
Used to iterate prompts (PROMPT_ITERATION.md)
```

## Database Schema

### VariationFeedback Model

```prisma
model VariationFeedback {
  id              String   @id @default(cuid())
  shop            String            // The Shopify store
  productGid      String            // Shopify product ID
  outputLanguage  String   @default("en")
  variationIndex  Int?              // 0, 1, or 2 (which version was used)
  rating          String?           // "bad" | "ok" | "good" (null = not responded yet)
  comment         String?           // Optional user comment
  savedAt         DateTime?         // When merchant saved to Shopify
  respondedAt     DateTime          // When feedback was recorded
  createdAt       DateTime
}
```

### Indices
- `shop, createdAt` — For aggregating by shop
- `shop, respondedAt` — For finding responses in a time window
- `shop, rating` — For counting good/ok/bad
- `shop, productGid, createdAt` — For per-product feedback

## Implementation Status

✅ **Completed**:
- [x] Prisma model + migration
- [x] API route `/api/variation-feedback` to record ratings
- [x] Analytics dashboard integration (`/app/analytics`)
- [x] `variation-feedback.server.ts` helper functions
- [x] Email template generator (`variation-feedback-email.server.ts`)
- [x] UI component integration in ProductGeneratorWorkbench

⏳ **Not yet implemented** (future):
- [ ] Scheduled cron job to send emails (3 days post-save)
- [ ] Email sending service integration (SendGrid, Mailgun, etc.)
- [ ] Inline in-app feedback UI (skip email if less preferred)
- [ ] Analytics export with feedback breakdown

## Next Steps

### 1. Add Cron Job for Email Delivery

Create a new route: `app/routes/cron.variation-feedback-emails.tsx`

```typescript
export const action: LoaderFunctionArgs = async ({ request }) => {
  // Verify CRON_SECRET header
  const secret = request.headers.get("authorization");
  if (secret !== `Bearer ${process.env.CRON_SECRET}`) {
    return json({ ok: false }, { status: 401 });
  }

  // Get all unresponded variations saved 3+ days ago
  const unresponded = await getUnrespondedVariations("some-shop", 3);
  
  // For each, generate email + send via your email service
  for (const item of unresponded) {
    const html = generateFeedbackEmailHtml(
      item.id,
      "Product Title",
      item.outputLanguage,
      "shop.myshopify.com"
    );
    
    // Send email to merchant
    // await sendEmail({
    //   to: merchantEmail,
    //   subject: "How did our AI-generated content perform?",
    //   html,
    // });
  }

  return json({ ok: true, sent: unresponded.length });
};
```

### 2. Choose Email Service

Options:
- **SendGrid** (recommended for Shopify apps)
- **Mailgun**
- **AWS SES**
- **Shopify's own email API** (if available)

Add to `.env`:
```
EMAIL_SERVICE=sendgrid
SENDGRID_API_KEY=...
SENDGRID_FROM_EMAIL=noreply@yourapp.example.com
```

### 3. Hook into merchant workflow

When `VariationFeedback` is created in `generator-action.server.ts`, you could:
- Schedule immediate email (for testing)
- Send within 24 hours (batch)
- Send in 3 days (optimal for feedback collection)

### 4. Dashboard Enhancements

In `/app/routes/app.analytics.tsx`, you can add:

```typescript
const feedbackByProduct = await getFeedbackByProduct(shop, days);

// Show per-product feedback breakdown
// Show "Customer satisfaction trend over time"
// Export feedback data in CSV
```

## Usage in ProductGeneratorWorkbench

When merchant saves generated content:

```typescript
// In ProductGeneratorWorkbench.onSaveToShopify():
fd.set("appliedVariationIndex", String(appliedIdx));
// This is now captured and recorded as VariationFeedback.variationIndex
```

## Usage in Analytics

```typescript
// In /app/routes/app.analytics.tsx
const feedbackStats = await getFeedbackStatsForShop(shop, days);

// Display:
// - Total responses
// - % good / ok / bad
// - Average quality score (0-2)
```

## Existing Helper Functions

### `variation-feedback.server.ts`

```typescript
// Get shop-wide feedback stats
getFeedbackStatsForShop(shop, days) → FeedbackStats

// Get feedback grouped by product
getFeedbackByProduct(shop, days) → Array<...>

// Get unresponded feedback (for email reminders)
getUnrespondedVariations(shop, daysSinceSave = 3)

// Record a merchant's feedback response
recordFeedback(feedbackId, rating, comment?)

// Utility
variationLabel(index) → "Version 1" | "Version 2" | etc.
```

### Email/UI Generation (`variation-feedback-email.server.ts`)

```typescript
// Generate HTML email
generateFeedbackEmailHtml(feedbackId, productTitle, language, shopDomain) → html

// Generate inline UI for in-app feedback
generateInlineFeedbackHtml(feedbackId, question?) → { html, buttons }

// Client-side script for button clicks
feedbackScript → js code
```

## Marketing & Onboarding

Once this is live:

1. **Highlight in app UI**: "Your generated content quality: 78% rated as Works Great"
2. **Case study material**: "Success rate of merchants using AI Page Optimizer"
3. **Prompt improvement**: Use feedback data to update prompts (see `PROMPT_ITERATION.md`)
4. **Upgrade motivation**: Show Free users: "Pro merchants see 85% high-quality content generation"

## Metrics to Track

Once deployed, monitor:

- `feedback_collection_rate` = responses / saves (target: >30%)
- `quality_score_avg` = avg of (good=2, ok=1, bad=0) (target: >1.5)
- `feedback_response_time` = days between save and response
- `per_product_quality` = which products get high ratings (inform prompt tuning)
