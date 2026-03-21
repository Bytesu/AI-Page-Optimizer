import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Page } from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { CompetitorAnalysisWorkbench } from "../components/CompetitorAnalysisWorkbench";
import { handleCompetitorAnalysisAction } from "../lib/competitor-action.server";
import { planFeatures } from "../lib/subscription-plan";
import { getSubscriptionTierForShop } from "../lib/subscription.server";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const tier = await getSubscriptionTierForShop(session.shop);
  return json({
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY?.trim()),
    competitorsAllowed: planFeatures(tier).competitors,
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  return handleCompetitorAnalysisAction(request, session.shop);
};

export default function CompetitorsPage() {
  const { openaiConfigured, competitorsAllowed } = useLoaderData<typeof loader>();

  return (
    <Page backAction={{ content: "Dashboard", url: "/app" }}>
      <TitleBar title="Competitor analysis" />
      <CompetitorAnalysisWorkbench
        openaiConfigured={openaiConfigured}
        actionPath="/app/competitors"
        competitorsAllowed={competitorsAllowed}
      />
    </Page>
  );
}
