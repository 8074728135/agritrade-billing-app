/**
 * Pure TypeScript GST calculation engine (Prompt 6).
 * - Zero UI or database dependencies.
 * - Zero floating-point money values (uses BigInt integer division with half-up rounding).
 */

export type EngineTaxMode = "REGULAR" | "COMPOSITION" | "UNREGISTERED";
export type EngineDocumentType = "TAX_INVOICE" | "BILL_OF_SUPPLY";

export interface GstLineInput {
  productId: string;
  name: string;
  hsnCode: string;
  unit: string;
  /** Quantity scaled by 1000 (e.g. 1.5 kg = 1500, 2 pcs = 2000). */
  quantityThousandths: number;
  /** Unit selling price in integer paise. */
  unitPricePaise: number;
  /** GST rate in basis points (e.g. 500 = 5%, 0 = exempt). Must come from the product. */
  gstRateBps: number;
}

export interface GstCalculationInput {
  sellerStateCode: string;
  placeOfSupplyStateCode: string;
  sellerTaxMode: EngineTaxMode;
  roundOffEnabled: boolean;
  items: GstLineInput[];
}

export interface GstLineOutput {
  productId: string;
  name: string;
  hsnCode: string;
  unit: string;
  quantityThousandths: number;
  unitPricePaise: number;
  gstRateBps: number;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
}

export interface GstCalculationResult {
  documentType: EngineDocumentType;
  isInterState: boolean;
  lines: GstLineOutput[];
  subtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  preRoundTotalPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
}

/**
 * Exact BigInt half-up division: round(numerator / denominator).
 * Both arguments must be non-negative; denominator > 0.
 */
function divRoundHalfUp(numerator: bigint, denominator: bigint): number {
  if (denominator <= BigInt(0)) {
    throw new Error("Denominator must be positive.");
  }
  if (numerator < BigInt(0)) {
    throw new Error("Numerator must be non-negative.");
  }
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  const rounded = remainder * BigInt(2) >= denominator ? quotient + BigInt(1) : quotient;
  return Number(rounded);
}

/**
 * Round total paise half-up to the nearest rupee (multiple of 100 paise)
 * and return the signed delta in paise (-49 .. +50).
 */
function computeRupeeRoundOffPaise(totalPaise: number): number {
  const rem = totalPaise % 100;
  if (rem === 0) return 0;
  if (rem >= 50) {
    return 100 - rem;
  }
  return -rem;
}

export function calculateInvoiceTotals(input: GstCalculationInput): GstCalculationResult {
  const isInterState =
    input.sellerStateCode.trim() !== input.placeOfSupplyStateCode.trim();

  const nonTaxableSeller =
    input.sellerTaxMode === "UNREGISTERED" || input.sellerTaxMode === "COMPOSITION";

  const allItemsExempt =
    input.items.length === 0 || input.items.every((item) => item.gstRateBps === 0);

  const documentType: EngineDocumentType =
    nonTaxableSeller || allItemsExempt ? "BILL_OF_SUPPLY" : "TAX_INVOICE";

  let subtotalPaise = 0;
  let cgstTotalPaise = 0;
  let sgstTotalPaise = 0;
  let igstTotalPaise = 0;

  const lines: GstLineOutput[] = input.items.map((item) => {
    if (!Number.isSafeInteger(item.quantityThousandths) || item.quantityThousandths < 0) {
      throw new Error(`Invalid quantityThousandths for ${item.name}`);
    }
    if (!Number.isSafeInteger(item.unitPricePaise) || item.unitPricePaise < 0) {
      throw new Error(`Invalid unitPricePaise for ${item.name}`);
    }
    if (!Number.isSafeInteger(item.gstRateBps) || item.gstRateBps < 0) {
      throw new Error(`Invalid gstRateBps for ${item.name}`);
    }

    const taxableValuePaise = divRoundHalfUp(
      BigInt(item.unitPricePaise) * BigInt(item.quantityThousandths),
      BigInt(1000),
    );

    let cgstPaise = 0;
    let sgstPaise = 0;
    let igstPaise = 0;

    if (documentType === "TAX_INVOICE" && item.gstRateBps > 0) {
      const taxableBig = BigInt(taxableValuePaise);
      if (isInterState) {
        igstPaise = divRoundHalfUp(taxableBig * BigInt(item.gstRateBps), BigInt(10000));
      } else {
        const halfBps = BigInt(Math.floor(item.gstRateBps / 2));
        const otherHalfBps = BigInt(item.gstRateBps) - halfBps;
        cgstPaise = divRoundHalfUp(taxableBig * halfBps, BigInt(10000));
        sgstPaise = divRoundHalfUp(taxableBig * otherHalfBps, BigInt(10000));
      }
    }

    const lineTotalPaise = taxableValuePaise + cgstPaise + sgstPaise + igstPaise;

    subtotalPaise += taxableValuePaise;
    cgstTotalPaise += cgstPaise;
    sgstTotalPaise += sgstPaise;
    igstTotalPaise += igstPaise;

    return {
      productId: item.productId,
      name: item.name,
      hsnCode: item.hsnCode,
      unit: item.unit,
      quantityThousandths: item.quantityThousandths,
      unitPricePaise: item.unitPricePaise,
      gstRateBps: documentType === "BILL_OF_SUPPLY" ? 0 : item.gstRateBps,
      taxableValuePaise,
      cgstPaise,
      sgstPaise,
      igstPaise,
      lineTotalPaise,
    };
  });

  const totalTaxPaise = cgstTotalPaise + sgstTotalPaise + igstTotalPaise;
  const preRoundTotalPaise = subtotalPaise + totalTaxPaise;
  const roundOffPaise = input.roundOffEnabled
    ? computeRupeeRoundOffPaise(preRoundTotalPaise)
    : 0;
  const grandTotalPaise = preRoundTotalPaise + roundOffPaise;

  return {
    documentType,
    isInterState,
    lines,
    subtotalPaise,
    cgstPaise: cgstTotalPaise,
    sgstPaise: sgstTotalPaise,
    igstPaise: igstTotalPaise,
    totalTaxPaise,
    preRoundTotalPaise,
    roundOffPaise,
    grandTotalPaise,
  };
}
