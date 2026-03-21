import { useNavigate } from "@remix-run/react";
import type { ReactNode } from "react";

export interface UpgradePromptCardProps {
  featureName: string;
  description: string;
  currentTier: "free" | "pro" | "advanced";
  recommendedTier: "pro" | "advanced";
  icon?: ReactNode;
}

/**
 * Inline upgrade prompt card shown when users hit feature limits
 *
 * Example: "Unlock 3-variation CRO scoring! Pro plan unlocks data-driven optimization."
 */
export function UpgradePromptCard({
  featureName,
  description,
  currentTier,
  recommendedTier,
  icon,
}: UpgradePromptCardProps) {
  const navigate = useNavigate();

  if (currentTier !== "free") {
    // Don't show prompts to paid users
    return null;
  }

  const tierLabel = recommendedTier === "advanced" ? "Advanced" : "Pro";
  const tierPrice = recommendedTier === "advanced" ? "$79" : "$29";

  return (
    <div
      style={{
        background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
        color: "white",
        padding: "20px",
        borderRadius: "8px",
        marginBottom: "16px",
        border: "1px solid rgba(255, 255, 255, 0.2)",
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
        {icon && <div style={{ fontSize: "24px", marginTop: "4px" }}>{icon}</div>}
        <div style={{ flex: 1 }}>
          <h3 style={{ margin: "0 0 8px 0", fontSize: "16px", fontWeight: 600 }}>
            Unlock {featureName}
          </h3>
          <p style={{ margin: "0 0 12px 0", fontSize: "14px", opacity: 0.95 }}>
            {description}
          </p>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              onClick={() => navigate("/app/billing")}
              style={{
                background: "white",
                color: "#667eea",
                border: "none",
                padding: "8px 16px",
                borderRadius: "4px",
                fontSize: "14px",
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLButtonElement).style.opacity = "0.9";
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.opacity = "1";
              }}
            >
              Upgrade to {tierLabel} ({tierPrice}/mo)
            </button>
            <button
              onClick={() => window.open("https://docs.example.com/features", "_blank")}
              style={{
                background: "transparent",
                color: "white",
                border: "1px solid white",
                padding: "8px 16px",
                borderRadius: "4px",
                fontSize: "14px",
                fontWeight: 500,
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLButtonElement).style.background =
                  "rgba(255, 255, 255, 0.1)";
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.background = "transparent";
              }}
            >
              Learn More
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
