import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import type Stripe from "stripe";
import {
  getStripe,
  persistStripeSubscriptionForShop,
} from "../lib/stripe-billing.server";

/**
 * Stripe webhook — configure endpoint URL + signing secret in the Stripe Dashboard.
 * No Shopify session; verified with Stripe-Signature.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, { status: 405 });
  }

  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!stripe || !secret) {
    return json({ error: "Stripe webhooks not configured" }, { status: 503 });
  }

  const sig = request.headers.get("stripe-signature");
  if (!sig) {
    return json({ error: "Missing stripe-signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    const raw = await request.text();
    event = stripe.webhooks.constructEvent(raw, sig, secret);
  } catch {
    return json({ error: "Invalid signature or payload" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const shop = session.metadata?.shop?.trim();
        if (shop && session.mode === "subscription") {
          const subId = session.subscription;
          if (typeof subId === "string" && subId) {
            const sub = await stripe.subscriptions.retrieve(subId);
            await persistStripeSubscriptionForShop(shop, sub);
          }
        }
        break;
      }
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const shop = sub.metadata?.shop?.trim();
        if (shop) {
          await persistStripeSubscriptionForShop(shop, sub);
        }
        break;
      }
      default:
        break;
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "handler error";
    return json({ error: msg }, { status: 500 });
  }

  return json({ received: true });
};

export default function StripeWebhookStub() {
  return (
    <p style={{ fontFamily: "system-ui", padding: 16 }}>
      Stripe sends POST requests to this URL only.
    </p>
  );
}
