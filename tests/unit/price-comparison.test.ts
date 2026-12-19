import { describe, it, expect } from "vitest";
import { computePerNormalizedUnitPricePaise, formatDataAge } from "@/services/price-comparison/normaliser";
import { LicensedCatalogProvider } from "@/services/price-comparison/licensed-provider";

describe("Price Comparison Normalisation & Provider (Prompt 11)", () => {
  it("computes exact per-kg price in paise for 500 g, 1 kg, and 5 kg packs", () => {
    // 500 g at ₹24.00 (2400 paise) -> ₹48.00/kg (4800 paise)
    const p500 = computePerNormalizedUnitPricePaise(2400, "500 g");
    expect(p500.perUnitPaise).toBe(4800);
    expect(p500.normalizedLabel).toBe("kg");

    // 1 kg at ₹46.00 (4600 paise) -> ₹46.00/kg (4600 paise)
    const p1kg = computePerNormalizedUnitPricePaise(4600, "1 kg");
    expect(p1kg.perUnitPaise).toBe(4600);
    expect(p1kg.normalizedLabel).toBe("kg");

    // 5 kg at ₹235.00 (23500 paise) -> ₹47.00/kg (4700 paise)
    const p5kg = computePerNormalizedUnitPricePaise(23500, "5 kg");
    expect(p5kg.perUnitPaise).toBe(4700);
    expect(p5kg.normalizedLabel).toBe("kg");
  });

  it("flags data older than 24 hours as stale with human age label", () => {
    const now = new Date("2026-12-12T10:00:00Z");
    const fresh = new Date("2026-12-12T06:00:00Z");
    const twoDaysOld = new Date("2026-12-10T08:00:00Z");

    expect(formatDataAge(fresh, now).isStale).toBe(false);
    const stale = formatDataAge(twoDaysOld, now);
    expect(stale.isStale).toBe(true);
    expect(stale.ageLabel).toBe("2 days ago");
  });

  it("LicensedCatalogProvider returns Amazon Fresh, Blinkit, and BigBasket only for passed store products", async () => {
    const provider = new LicensedCatalogProvider();
    const res = await provider.fetchListingsForProducts([
      { id: "p1", sku: "VEG-001", nameEn: "Tomato (Nattu)", unit: "KG", isLoose: true },
      { id: "p2", sku: "CUSTOM-99", nameEn: "Organic Honey", unit: "PACK", isLoose: false, todayPricePaise: 24000 },
    ]);
    expect(Object.keys(res)).toEqual(["p1", "p2"]);
    expect(res["p1"].map((x) => x.marketplaceName)).toEqual([
      "Amazon Fresh",
      "Blinkit",
      "BigBasket",
    ]);
    expect(res["p2"].map((x) => x.marketplaceName)).toEqual([
      "Amazon Fresh",
      "Blinkit",
      "BigBasket",
    ]);
    expect(res["p1"][0].source).toBe("LicensedCatalogProvider");
  });
});
