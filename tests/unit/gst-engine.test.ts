import { describe, it, expect } from "vitest";
import { calculateInvoiceTotals } from "@/lib/gst-engine";

describe("GST Calculation Engine (Prompt 6)", () => {
  it("calculates same-state CGST + SGST split equally per line", () => {
    const res = calculateInvoiceTotals({
      sellerStateCode: "33",
      placeOfSupplyStateCode: "33",
      sellerTaxMode: "REGULAR",
      roundOffEnabled: false,
      items: [
        {
          productId: "p1",
          name: "Toor Dal",
          hsnCode: "0713",
          unit: "PACK",
          quantityThousandths: 2000, // 2 packs
          unitPricePaise: 14800, // ₹148.00
          gstRateBps: 500, // 5%
        },
      ],
    });

    // Taxable = 29600 paise (₹296.00)
    // CGST 2.5% = 740, SGST 2.5% = 740, Total = 31080
    expect(res.documentType).toBe("TAX_INVOICE");
    expect(res.isInterState).toBe(false);
    expect(res.subtotalPaise).toBe(29600);
    expect(res.cgstPaise).toBe(740);
    expect(res.sgstPaise).toBe(740);
    expect(res.igstPaise).toBe(0);
    expect(res.grandTotalPaise).toBe(31080);
  });

  it("calculates inter-state IGST", () => {
    const res = calculateInvoiceTotals({
      sellerStateCode: "33",
      placeOfSupplyStateCode: "36",
      sellerTaxMode: "REGULAR",
      roundOffEnabled: false,
      items: [
        {
          productId: "p1",
          name: "Pure Cow Ghee",
          hsnCode: "0405",
          unit: "PACK",
          quantityThousandths: 1000,
          unitPricePaise: 32500, // ₹325.00
          gstRateBps: 1200, // 12%
        },
      ],
    });

    // 12% of 32500 = 3900 paise IGST
    expect(res.documentType).toBe("TAX_INVOICE");
    expect(res.isInterState).toBe(true);
    expect(res.cgstPaise).toBe(0);
    expect(res.sgstPaise).toBe(0);
    expect(res.igstPaise).toBe(3900);
    expect(res.grandTotalPaise).toBe(36400);
  });

  it("produces Bill of Supply when all items are exempt (0%)", () => {
    const res = calculateInvoiceTotals({
      sellerStateCode: "33",
      placeOfSupplyStateCode: "33",
      sellerTaxMode: "REGULAR",
      roundOffEnabled: false,
      items: [
        {
          productId: "v1",
          name: "Tomato",
          hsnCode: "0702",
          unit: "KG",
          quantityThousandths: 1500, // 1.5 kg
          unitPricePaise: 3600, // ₹36.00
          gstRateBps: 0,
        },
      ],
    });

    expect(res.documentType).toBe("BILL_OF_SUPPLY");
    expect(res.subtotalPaise).toBe(5400);
    expect(res.totalTaxPaise).toBe(0);
    expect(res.grandTotalPaise).toBe(5400);
  });

  it("produces Bill of Supply with zero tax for COMPOSITION and UNREGISTERED sellers", () => {
    for (const mode of ["COMPOSITION", "UNREGISTERED"] as const) {
      const res = calculateInvoiceTotals({
        sellerStateCode: "33",
        placeOfSupplyStateCode: "33",
        sellerTaxMode: mode,
        roundOffEnabled: false,
        items: [
          {
            productId: "p1",
            name: "Coffee Powder",
            hsnCode: "0901",
            unit: "PACK",
            quantityThousandths: 1000,
            unitPricePaise: 24500,
            gstRateBps: 1800,
          },
        ],
      });
      expect(res.documentType).toBe("BILL_OF_SUPPLY");
      expect(res.cgstPaise).toBe(0);
      expect(res.sgstPaise).toBe(0);
      expect(res.igstPaise).toBe(0);
      expect(res.grandTotalPaise).toBe(24500);
      expect(res.lines[0].gstRateBps).toBe(0);
    }
  });

  it("handles mixed-rate carts accurately to the paisa", () => {
    const res = calculateInvoiceTotals({
      sellerStateCode: "33",
      placeOfSupplyStateCode: "33",
      sellerTaxMode: "REGULAR",
      roundOffEnabled: false,
      items: [
        {
          productId: "v1",
          name: "Onion",
          hsnCode: "0703",
          unit: "KG",
          quantityThousandths: 2500, // 2.5 kg @ ₹42 = ₹105.00
          unitPricePaise: 4200,
          gstRateBps: 0,
        },
        {
          productId: "o1",
          name: "Sunflower Oil",
          hsnCode: "1512",
          unit: "LITRE",
          quantityThousandths: 1000, // 1 L @ ₹138 = ₹138.00 + 5% (₹3.45 + ₹3.45)
          unitPricePaise: 13800,
          gstRateBps: 500,
        },
        {
          productId: "c1",
          name: "Filter Coffee",
          hsnCode: "0901",
          unit: "PACK",
          quantityThousandths: 1000, // 1 pack @ ₹245 = ₹245.00 + 18% (₹22.05 + ₹22.05)
          unitPricePaise: 24500,
          gstRateBps: 1800,
        },
      ],
    });

    expect(res.documentType).toBe("TAX_INVOICE");
    expect(res.subtotalPaise).toBe(10500 + 13800 + 24500); // 48800
    expect(res.cgstPaise).toBe(0 + 345 + 2205); // 2550
    expect(res.sgstPaise).toBe(0 + 345 + 2205); // 2550
    expect(res.grandTotalPaise).toBe(48800 + 5100); // 53900
  });

  it("applies half-up rounding per line and optional rupee round-off", () => {
    // 0.333 kg at ₹10.00 (1000 paise) -> 333 paise taxable
    // 5% GST -> 2.5% CGST on 333 = 8.325 -> 8 paise; SGST = 8 paise
    // Test exact .5 boundary: 100 paise * 2.5% = 2.5 paise -> half-up = 3 paise each!
    const boundary = calculateInvoiceTotals({
      sellerStateCode: "33",
      placeOfSupplyStateCode: "33",
      sellerTaxMode: "REGULAR",
      roundOffEnabled: true,
      items: [
        {
          productId: "b1",
          name: "Sample",
          hsnCode: "0910",
          unit: "PACK",
          quantityThousandths: 1000,
          unitPricePaise: 100, // ₹1.00
          gstRateBps: 500, // 2.5% CGST = 2.5 -> 3 paise; SGST = 3 paise -> total 106
        },
      ],
    });
    expect(boundary.lines[0].cgstPaise).toBe(3);
    expect(boundary.lines[0].sgstPaise).toBe(3);
    expect(boundary.preRoundTotalPaise).toBe(106);
    expect(boundary.roundOffPaise).toBe(-6);
    expect(boundary.grandTotalPaise).toBe(100);

    // Test +50 paise round-up boundary: ₹10.50 -> ₹11.00
    const halfRupee = calculateInvoiceTotals({
      sellerStateCode: "33",
      placeOfSupplyStateCode: "33",
      sellerTaxMode: "REGULAR",
      roundOffEnabled: true,
      items: [
        {
          productId: "b2",
          name: "Exempt Item",
          hsnCode: "0702",
          unit: "KG",
          quantityThousandths: 1000,
          unitPricePaise: 1050,
          gstRateBps: 0,
        },
      ],
    });
    expect(halfRupee.roundOffPaise).toBe(50);
    expect(halfRupee.grandTotalPaise).toBe(1100);
  });

  it("handles an empty cart cleanly", () => {
    const res = calculateInvoiceTotals({
      sellerStateCode: "33",
      placeOfSupplyStateCode: "33",
      sellerTaxMode: "REGULAR",
      roundOffEnabled: true,
      items: [],
    });
    expect(res.documentType).toBe("BILL_OF_SUPPLY");
    expect(res.lines).toHaveLength(0);
    expect(res.subtotalPaise).toBe(0);
    expect(res.grandTotalPaise).toBe(0);
  });
});
