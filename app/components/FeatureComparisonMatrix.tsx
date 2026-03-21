import { useNavigate } from "@remix-run/react";
import { TIER_FEATURES } from "../lib/billing-optimizer.server";
import type { SubscriptionTier } from "../lib/subscription-plan";

export interface FeatureComparisonMatrixProps {
  currentTier: SubscriptionTier;
  onSelectTier?: (tier: SubscriptionTier) => void;
}

/**
 * Feature comparison matrix showing what's available in each tier
 * Displays Free, Pro, and Advanced side-by-side
 */
export function FeatureComparisonMatrix({
  currentTier,
  onSelectTier,
}: FeatureComparisonMatrixProps) {
  const navigate = useNavigate();
  const tiers: SubscriptionTier[] = ["free", "pro", "advanced"];

  // Get all unique features
  const allFeatures = new Set<string>();
  for (const tierData of Object.values(TIER_FEATURES)) {
    for (const feature of tierData.features) {
      allFeatures.add(feature.name);
    }
  }

  return (
    <div style={{ overflowX: "auto", marginBottom: "24px" }}>
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          background: "white",
          borderRadius: "8px",
          overflow: "hidden",
          boxShadow: "0 2px 8px rgba(0, 0, 0, 0.1)",
        }}
      >
        <thead>
          <tr style={{ background: "#f8f9fa", borderBottom: "2px solid #e0e0e0" }}>
            <th
              style={{
                padding: "16px",
                textAlign: "left",
                fontWeight: 600,
                fontSize: "14px",
              }}
            >
              Features
            </th>
            {tiers.map((tier) => (
              <th
                key={tier}
                style={{
                  padding: "16px",
                  textAlign: "center",
                  fontWeight: 600,
                  fontSize: "14px",
                  background: tier === currentTier ? "#f0f7ff" : undefined,
                  borderRight: "1px solid #e0e0e0",
                }}
              >
                <div>{TIER_FEATURES[tier].label}</div>
                {tier !== "free" && (
                  <div style={{ fontSize: "12px", color: "#666", marginTop: "4px" }}>
                    / month or $262 / year <span style={{ textDecoration: "line-through" }}>
                      $348
                    </span>
                  </div>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from(allFeatures).map((featureName, idx) => (
            <tr
              key={featureName}
              style={{
                borderBottom: "1px solid #e0e0e0",
                background: idx % 2 === 0 ? "transparent" : "#f9f9f9",
              }}
            >
              <td style={{ padding: "12px 16px", fontSize: "14px", fontWeight: 500 }}>
                {featureName}
              </td>
              {tiers.map((tier) => {
                const tierData = TIER_FEATURES[tier];
                const feature = tierData.features.find((f) => f.name === featureName);
                const included = feature?.included ?? false;

                return (
                  <td
                    key={`${tier}-${featureName}`}
                    style={{
                      padding: "12px 16px",
                      textAlign: "center",
                      fontSize: "14px",
                      background: tier === currentTier ? "#f0f7ff" : undefined,
                      borderRight: "1px solid #e0e0e0",
                    }}
                  >
                    {included ? (
                      <span style={{ color: "#22863a", fontWeight: 600 }}>✓</span>
                    ) : (
                      <span style={{ color: "#ccc" }}>–</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Action buttons */}
      <div style={{ display: "flex", gap: "12px", justifyContent: "center", marginTop: "24px" }}>
        {tiers.map((tier) => {
          if (tier === currentTier) {
            return (
              <button
                key={tier}
                disabled
                style={{
                  padding: "12px 24px",
                  borderRadius: "4px",
                  border: "2px solid #667eea",
                  background: "transparent",
                  color: "#667eea",
                  fontSize: "14px",
                  fontWeight: 600,
                  cursor: "default",
                }}
              >
                Current Plan
              </button>
            );
          }

          return (
            <button
              key={tier}
              onClick={() => {
                if (onSelectTier) onSelectTier(tier);
                navigate("/app/billing");
              }}
              style={{
                padding: "12px 24px",
                borderRadius: "4px",
                border: "none",
                background: tier === "advanced" ? "#764ba2" : "#667eea",
                color: "white",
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
              Upgrade to {tier === "pro" ? "Pro" : "Advanced"}
            </button>
          );
        })}
      </div>
    </div>
  );
}
