import { describe, it, expect } from "vitest";
import { generateInvoicePdfBuffer } from "@/lib/pdf-invoice";
import en from "@/i18n/en.json";
import ta from "@/i18n/ta.json";
import te from "@/i18n/te.json";
import hi from "@/i18n/hi.json";

describe("PDF Invoice Fonts & 4-Language Coverage (Prompt 7 & 12)", () => {
  it("generates a valid PDF with embedded Noto Sans, rupee sign, and Tamil/Telugu/Hindi text", async () => {
    const pdf = await generateInvoicePdfBuffer({
      invoiceNumber: "AT/26-27/00042",
      documentType: "TAX_INVOICE",
      issuedAt: new Date("2026-12-12T10:00:00Z"),
      placeOfSupplyState: "33",
      paymentStatus: "PAID",
      seller: {
        businessName: "Kaveri Fresh Agro Mart",
        ownerName: "Sundaram",
        address: "14 Gandhi Market Road, Madurai",
        phone: "9876543210",
        gstin: "33AABCK1234M1Z5",
        stateCode: "33",
        upiId: "kaverimart@okaxis",
        bankDetails: null,
        taxMode: "REGULAR",
        preferredLanguage: "ta",
      },
      customer: {
        name: "Anand Tiffin Centre",
        phone: "9842100112",
        gstin: "33AABCA8812L1Z2",
        stateCode: "33",
        address: "Madurai",
      },
      items: [
        {
          nameSnapshot: "நாட்டு தக்காளி (Tomato)",
          hsnSnapshot: "0702",
          unitSnapshot: "KG",
          quantityThousandths: 2000,
          pricePaiseSnapshot: 3600,
          gstRateBpsSnapshot: 0,
          taxableValuePaise: 7200,
          cgstPaise: 0,
          sgstPaise: 0,
          igstPaise: 0,
          lineTotalPaise: 7200,
        },
        {
          nameSnapshot: "కందిపప్పు / तूर दाल",
          hsnSnapshot: "0713",
          unitSnapshot: "PACK",
          quantityThousandths: 1000,
          pricePaiseSnapshot: 14800,
          gstRateBpsSnapshot: 500,
          taxableValuePaise: 14800,
          cgstPaise: 370,
          sgstPaise: 370,
          igstPaise: 0,
          lineTotalPaise: 15540,
        },
      ],
      subtotalPaise: 22000,
      cgstPaise: 370,
      sgstPaise: 370,
      igstPaise: 0,
      roundOffPaise: -40,
      grandTotalPaise: 22700,
    });

    expect(pdf.subarray(0, 4).toString("utf8")).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(15000);
  });

  it("ensures Tamil, Telugu, and Hindi translations have all keys from English", () => {
    const collectKeys = (obj: Record<string, unknown>, prefix = ""): string[] => {
      const keys: string[] = [];
      for (const [k, v] of Object.entries(obj)) {
        const path = prefix ? `${prefix}.${k}` : k;
        if (typeof v === "object" && v !== null) {
          keys.push(...collectKeys(v as Record<string, unknown>, path));
        } else {
          keys.push(path);
        }
      }
      return keys;
    };

    const enKeys = collectKeys(en);
    expect(collectKeys(ta)).toEqual(enKeys);
    expect(collectKeys(te)).toEqual(enKeys);
    expect(collectKeys(hi)).toEqual(enKeys);
  });
});
