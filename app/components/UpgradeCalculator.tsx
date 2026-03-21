import { useState } from "react";
import { calculateROI, getDiscountedPrice } from "../lib/billing-optimizer.server";
import type { SubscriptionTier } from "../lib/subscription-plan";

export interface UpgradeCalculatorProps {
  currentTier: SubscriptionTier;
  analyticsProductCount: number;
}

/**
 * ROI calculator showing savings and break-even for tier upgrades
 */
export function UpgradeCalculator({
  currentTier,
  analyticsProductCount,
}: UpgradeCalculatorProps) {
  const [selectedTargetTier, setSelectedTargetTier] = useState<SubscriptionTier>("pro");
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "annual">("monthly");

  const roi = calculateROI(currentTier, selectedTargetTier, analyticsProductCount);
  const monthlyPrice = getDiscountedPrice(selectedTargetTier, "monthly");

  if (currentTier === selectedTargetTier || currentTier === "advanced") {
    return null;
  }

  return (
    <div
      style={{
        background: "white",
        border: "1px solid #e0e0e0",
        borderRadius: "8px",
        padding: "24px",
        marginBottom: "24px",
      }}
    >
      <h3 style={{ margin: "0 0 16px 0", fontSize: "18px", fontWeight: 600 }}>
        Upgrade ROI Calculator
      </h3>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "16px",
          marginBottom: "24px",
        }}
      >
        <div>
          <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "8px" }}>
            Target Plan
          </label>
          <select
            value={selectedTargetTier}
            onChange={(e) => setSelectedTargetTier(e.target.value as SubscriptionTier)}
            style={{
              width: "100%",
              padding: "8px 12px",
              border: "1px solid #ccc",
              borderRadius: "4px",
              fontSize: "14px",
            }}
          >
            {currentTier !== "free" && <option value="advanced">Advanced ($79/mo)</option>}
            {currentTier !== "pro" && <option value="pro">Pro ($29/mo)</option>}
          </select>
        </div>

        <div>
          <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "8px" }}>
            Billing Period
          </label>
          <select
            value={billingPeriod}
            onChange={(e) => setBillingPeriod(e.target.value as "monthly" | "annual")}
            style={{
              width: "100%",
              padding: "8px 12px",
              border: "1px solid #ccc",
              borderRadius: "4px",
              fontSize: "14px",
            }}
          >
            <option value="monthly">Monthly</option>
            <option value="annual">Annual (10% discount)</option>
          </select>
        </div>
      </div>

      {/* ROI metrics */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "24px" }}>
        <div
          style={{
            background: "#f0f7ff",
            padding: "12px",
            borderRadius: "4px",
            borderLeft: "4px solid #667eea",
          }}
        >
          <div style={{ fontSize: "12px", color: "#666" }}>Monthly Cost</div>
          <div style={{ fontSize: "20px", fontWeight: 700, color: "#667eea" }}>
            ${(monthlyPrice / 100).toFixed(2)}
          </div>
        </div>

        <div
          style={{
            background: "#f0fff4",
            padding: "12px",
            borderRadius: "4px",
            borderLeft: "4px solid #22863a",
          }}
        >
          <div style={{ fontSize: "12px", color: "#666" }}>Potential Monthly Value</div>
          <div style={{ fontSize: "20px", fontWeight: 700, color: "#22863a" }}>
            ${roi.savingsPerMonth}
          </div>
        </div>

        <div
          style={{
            background: "#fffbf0",
            padding: "12px",
            borderRadius: "4px",
            borderLeft: "4px solid #f39c12",
          }}
        >
          <div style={{ fontSize: "12px", color: "#666" }}>Break-Even Period</div>
          <div style={{ fontSize: "18px", fontWeight: 700, color: "#f39c12" }}>
            {roi.breakEvenDays} days
          </div>
          {roi.breakEvenDays <= 30 && (
            <div style={{ fontSize: "11px", color: "#f39c12", marginTop: "2px" }}>
              ✓ Pays for itself in less than a month
            </div>
          )}
        </div>

        <div
          style={{
            background: "#f5f5f5",
            padding: "12px",
            borderRadius: "4px",
            borderLeft: "4px solid #666",
          }}
        >
          <div style={{ fontSize: "12px", color: "#666" }}>Projected Improvement</div>
          <div style={{ fontSize: "18px", fontWeight: 700, color: "#333" }}>
            +{roi.projectedImprovementPercent}%
          </div>
          <div style={{ fontSize: "11px", color: "#666", marginTop: "2px" }}>
            Based on {analyticsProductCount} products
          </div>
        </div>
      </div>

      {/* Explanation */}
      <div
        style={{
          background: "#f9f9f9",
          padding: "12px",
          borderRadius: "4px",
          fontSize: "13px",
          color: "#666",
          lineHeight: "1.6",
        }}
      >
        <p style={{ margin: 0 }}>
          <strong>What this shows:</strong> Based on your {analyticsProductCount} products and typical conversion
          improvements of ~2% per optimized product, we estimate your upgrade could
          generate ${roi.savingsPerMonth} in additional monthly revenue. The upgrade pays for itself in{" "}
          <strong>{roi.breakEvenDays} days</strong>.
        </p>
        <p style={{ margin: "12px 0 0 0", fontSize: "12px", color: "#999" }}>
          *Estimates based on average AOV and conversion rates. Your actual results may vary.
        </p>
      </div>
    </div>
  );
}
