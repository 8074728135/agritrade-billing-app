/**
 * Configurable Indian GST slabs (in basis points: 1% = 100 bps).
 *
 * IMPORTANT COMPLIANCE NOTE:
 * GST rates, exemptions, HSN codes, and invoice rules change via CBIC notifications.
 * Confirm all rates and document types against current government notifications
 * or with a Chartered Accountant before going live in production.
 */
export interface GstRateOption {
  bps: number;
  label: string;
  description: string;
}

export const GST_RATE_OPTIONS: readonly GstRateOption[] = [
  { bps: 0, label: "0% (Exempt)", description: "Fresh vegetables, fruits, unbranded staples" },
  { bps: 500, label: "5%", description: "Packaged food grains, edible oils, spices" },
  { bps: 1200, label: "12%", description: "Butter, ghee, processed fruit juices" },
  { bps: 1800, label: "18%", description: "Packaged snacks, beverages, personal care" },
  { bps: 2800, label: "28%", description: "Aerated drinks and luxury items" },
] as const;

export const ALLOWED_GST_BPS = new Set(GST_RATE_OPTIONS.map((r) => r.bps));

export const GST_VERIFICATION_NOTICE =
  "GST rates and invoice rules are configurable. Verify current HSN codes and slabs with official CBIC notifications or a Chartered Accountant before live use.";
