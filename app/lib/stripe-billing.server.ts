import Stripe from "stripe";
import prisma from "../db.server";
import type { SubscriptionTier } from "./subscription-plan";

let stripeSingleton: Stripe | null | undefined;

export function getStripe(): Stripe | null {
  if (stripeSingleton !== undefined) return stripeSingleton;
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    stripeSingleton = null;
    return null;
  }
  stripeSingleton = new Stripe(key);
  return stripeSingleton;
}

export function stripeBillingConfigured(): boolean {
  return Boolean(
    process.env.STRIPE_SECRET_KEY?.trim() &&
      process.env.STRIPE_WEBHOOK_SECRET?.trim() &&
      process.env.STRIPE_PRICE_PRO?.trim() &&
      process.env.STRIPE_PRICE_ADVANCED?.trim(),
  );
}

function priceIdToTier(priceId: string | undefined): SubscriptionTier {
  if (!priceId) return "free";
  const pro = process.env.STRIPE_PRICE_PRO?.trim();
  const adv = process.env.STRIPE_PRICE_ADVANCED?.trim();
  if (adv && priceId === adv) return "advanced";
  if (pro && priceId === pro) return "pro";
  return "free";
}

export function tierFromStripeSubscription(sub: Stripe.Subscription): SubscriptionTier {
  const st = sub.status;
  if (st !== "active" && st !== "trialing") return "free";
  let tier: SubscriptionTier = "free";
  for (const item of sub.items.data) {
    const pid = typeof item.price === "string" ? undefined : item.price?.id;
    const t = priceIdToTier(pid);
    if (t === "advanced") tier = "advanced";
    else if (t === "pro" && tier !== "advanced") tier = "pro";
  }
  return tier;
}

export async function persistStripeSubscriptionForShop(
  shop: string,
  sub: Stripe.Subscription,
): Promise<void> {
  const customerId =
    typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? null;
  const tier = tierFromStripeSubscription(sub);
  const active = sub.status === "active" || sub.status === "trialing";
  const effectiveTier = active ? tier : "free";
  const periodEnd =
    typeof sub.current_period_end === "number"
      ? new Date(sub.current_period_end * 1000)
      : null;
  const ended =
    sub.status === "canceled" ||
    sub.status === "incomplete_expired" ||
    sub.status === "unpaid";

  await prisma.shopBilling.upsert({
    where: { shop },
    create: {
      shop,
      stripeCustomerId: customerId,
      stripeSubscriptionId: ended ? null : sub.id,
      tier: effectiveTier,
      status: sub.status,
      currentPeriodEnd: periodEnd,
    },
    update: {
      stripeCustomerId: customerId ?? undefined,
      stripeSubscriptionId: ended ? null : sub.id,
      tier: effectiveTier,
      status: sub.status,
      currentPeriodEnd: periodEnd,
    },
  });
}

export async function syncShopBillingFromStripe(shop: string): Promise<void> {
  const stripe = getStripe();
  if (!stripe) return;
  const row = await prisma.shopBilling.findUnique({ where: { shop } });
  if (!row?.stripeSubscriptionId) return;
  try {
    const sub = await stripe.subscriptions.retrieve(row.stripeSubscriptionId);
    await persistStripeSubscriptionForShop(shop, sub);
  } catch {
    /* deleted or invalid */
  }
}

function appOrigin(): string {
  return process.env.SHOPIFY_APP_URL?.trim().replace(/\/$/, "") || "";
}

export async function createCheckoutSession(input: {
  shop: string;
  plan: "pro" | "advanced";
  billingPeriod?: "monthly" | "annual";
  customerEmail?: string | null;
}): Promise<{ url: string } | { error: string }> {
  const stripe = getStripe();
  const plan = input.plan;
  const period = input.billingPeriod ?? "monthly";
  
  // Determine which price ID to use (monthly or annual)
  // For now, use the monthly price; in production, set up separate annual prices in Stripe
  const priceId =
    plan === "advanced"
      ? process.env.STRIPE_PRICE_ADVANCED?.trim()
      : process.env.STRIPE_PRICE_PRO?.trim();
  
  const base = appOrigin();
  if (!stripe || !priceId || !base) {
    return { error: "Stripe billing is not configured (keys, price IDs, SHOPIFY_APP_URL)." };
  }

  // For annual billing, apply 10% discount via coupon or by using a separate price ID
  // TODO: Create annual price IDs in Stripe: STRIPE_PRICE_PRO_ANNUAL, STRIPE_PRICE_ADVANCED_ANNUAL
  // For now, monthly billing is the default
  const couponCode = period === "annual" ? "ANNUAL10" : undefined;

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${base}/app/billing?checkout=success`,
    cancel_url: `${base}/app/billing?checkout=canceled`,
    metadata: { shop: input.shop, billingPeriod: period },
    subscription_data: {
      metadata: { shop: input.shop, billingPeriod: period },
    },
    discounts: couponCode ? [{ coupon: couponCode }] : undefined,
    ...(input.customerEmail?.trim()
      ? { customer_email: input.customerEmail.trim() }
      : {}),
  });

  if (!session.url) return { error: "Stripe did not return a checkout URL." };
  return { url: session.url };
}

export async function createBillingPortalSession(
  shop: string,
): Promise<{ url: string } | { error: string }> {
  const stripe = getStripe();
  const base = appOrigin();
  if (!stripe || !base) {
    return { error: "Stripe billing is not configured." };
  }
  const row = await prisma.shopBilling.findUnique({ where: { shop } });
  const customerId = row?.stripeCustomerId?.trim();
  if (!customerId) {
    return { error: "No Stripe customer on file — subscribe first." };
  }
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: `${base}/app/billing`,
  });
  return { url: session.url };
}
