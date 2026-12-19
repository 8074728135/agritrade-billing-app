import { describe, it, expect } from "vitest";
import { formatPaise, parseRupeesToPaise, paiseToIndianWords } from "@/lib/money";
import {
  formatBaseStock,
  parseQuantityInputToThousandths,
  quantityThousandthsToBaseUnits,
} from "@/lib/units";
import { validateGstin } from "@/lib/states";
import { formatInvoiceNumber, getIndianFinancialYear } from "@/lib/invoice-number";
import { buildUpiPaymentUri } from "@/lib/upi-and-media";

describe("Money, Units, GSTIN & Invoice Number Formatting", () => {
  it("formats paise with rupee sign and Indian digit grouping", () => {
    expect(formatPaise(0)).toBe("₹0.00");
    expect(formatPaise(12345600)).toBe("₹1,23,456.00");
    expect(formatPaise(10000050)).toBe("₹1,00,000.50");
    expect(formatPaise(-1400)).toBe("-₹14.00");
  });

  it("parses rupee strings into exact integer paise without floats", () => {
    expect(parseRupeesToPaise("1,23,456.78")).toBe(12345678);
    expect(parseRupeesToPaise("36.5")).toBe(3650);
    expect(parseRupeesToPaise("19.995")).toBe(2000);
  });

  it("converts paise to Indian words", () => {
    expect(paiseToIndianWords(12345600)).toBe(
      "One Lakh Twenty Three Thousand Four Hundred Fifty Six Rupees Only",
    );
    expect(paiseToIndianWords(150)).toBe("One Rupee and Fifty Paise Only");
  });

  it("converts kg/litre/dozen/piece units to integer base units cleanly", () => {
    expect(quantityThousandthsToBaseUnits(1500, "KG")).toBe(1500);
    expect(quantityThousandthsToBaseUnits(2000, "DOZEN")).toBe(24);
    expect(formatBaseStock(12500, "KG")).toBe("12.5 kg");
    expect(parseQuantityInputToThousandths("1.5", "PIECE")).toBe(1000);
    expect(parseQuantityInputToThousandths("1.25", "KG")).toBe(1250);
  });

  it("validates 15-character GSTIN and rejects malformed values", () => {
    expect(validateGstin("33AABCK1234M1Z5").valid).toBe(true);
    expect(validateGstin("33AABCK123").valid).toBe(false);
    expect(validateGstin("99AABCK1234M1Z5").valid).toBe(false);
    expect(validateGstin("").valid).toBe(true);
  });

  it("formats invoice numbers within 16 characters per Indian financial year", () => {
    expect(getIndianFinancialYear(new Date("2026-12-12T00:00:00Z"))).toBe("26-27");
    expect(getIndianFinancialYear(new Date("2027-02-15T00:00:00Z"))).toBe("26-27");
    expect(getIndianFinancialYear(new Date("2027-04-01T00:00:00Z"))).toBe("27-28");

    const num = formatInvoiceNumber("AT", "26-27", 42);
    expect(num).toBe("AT/26-27/00042");
    expect(num.length).toBeLessThanOrEqual(16);

    const longPrefix = formatInvoiceNumber("AGRI", "26-27", 12345);
    expect(longPrefix.length).toBeLessThanOrEqual(16);
  });

  it("builds NPCI-compliant UPI URI using %20 encoding and without unsigned tr param", () => {
    const uri = buildUpiPaymentUri({
      upiId: "msgowrish@sbi",
      payeeName: "Kaveri Fresh Agro Mart",
      amountPaise: 1500,
      note: "Order Demo",
    });
    expect(uri).toContain("upi://pay?");
    expect(uri).toContain("pa=msgowrish%40sbi");
    expect(uri).toContain("pn=Kaveri%20Fresh%20Agro%20Mart");
    expect(uri).toContain("am=15.00");
    expect(uri).toContain("cu=INR");
    expect(uri).not.toContain("+");
    expect(uri).not.toContain("tr=");
  });
});
