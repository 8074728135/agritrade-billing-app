export type UnitCode = "KG" | "G" | "LITRE" | "PIECE" | "DOZEN" | "PACK";
export type BaseUnitCode = "G" | "ML" | "PIECE";

export function getBaseUnit(unit: UnitCode): BaseUnitCode {
  switch (unit) {
    case "KG":
    case "G":
      return "G";
    case "LITRE":
      return "ML";
    case "PIECE":
    case "DOZEN":
    case "PACK":
      return "PIECE";
  }
}

export function allowsDecimalQuantity(unit: UnitCode): boolean {
  return unit === "KG" || unit === "LITRE";
}

/**
 * Convert an integer-scaled quantity (thousandths, e.g. 1.5 -> 1500) in `unit`
 * into integer base units (g, ml, or piece).
 */
export function quantityThousandthsToBaseUnits(quantityThousandths: number, unit: UnitCode): number {
  switch (unit) {
    case "KG":
    case "LITRE":
      // 1 kg = 1000 g; quantityThousandths already scaled by 1000
      return Math.round(quantityThousandths);
    case "G":
      return Math.round(quantityThousandths / 1000);
    case "DOZEN":
      return Math.round((quantityThousandths * 12) / 1000);
    case "PIECE":
    case "PACK":
      return Math.round(quantityThousandths / 1000);
  }
}

export function formatQuantity(quantityThousandths: number, unit: UnitCode): string {
  const whole = Math.floor(quantityThousandths / 1000);
  if (!allowsDecimalQuantity(unit)) {
    return `${whole}`;
  }
  const rem = Math.abs(quantityThousandths % 1000);
  if (rem === 0) {
    return `${whole}`;
  }
  return `${whole}.${String(rem).padStart(3, "0").replace(/0+$/, "")}`;
}

/**
 * Format stock stored in base units (g, ml, piece) cleanly for display.
 * Vegetables/weight stored in grams display in kg when >= 1000 g or for KG products.
 */
export function formatBaseStock(baseUnits: number, unit: UnitCode): string {
  const sign = baseUnits < 0 ? "-" : "";
  const abs = Math.abs(baseUnits);
  const base = getBaseUnit(unit);
  if (base === "G") {
    if (unit === "KG" || abs >= 1000) {
      const kg = Math.floor(abs / 1000);
      const g = abs % 1000;
      const dec = g === 0 ? "" : `.${String(g).padStart(3, "0").replace(/0+$/, "")}`;
      return `${sign}${kg}${dec} kg`;
    }
    return `${sign}${abs} g`;
  }
  if (base === "ML") {
    const l = Math.floor(abs / 1000);
    const ml = abs % 1000;
    const dec = ml === 0 ? "" : `.${String(ml).padStart(3, "0").replace(/0+$/, "")}`;
    return `${sign}${l}${dec} L`;
  }
  return `${sign}${abs} pcs`;
}

export function parseQuantityInputToThousandths(raw: string, unit: UnitCode): number {
  const cleaned = raw.trim();
  if (!cleaned) return 0;
  const match = /^(\d+)(?:\.(\d*))?$/.exec(cleaned);
  if (!match) return 0;
  const whole = Number.parseInt(match[1], 10);
  if (!allowsDecimalQuantity(unit)) {
    return whole * 1000;
  }
  const frac = ((match[2] ?? "") + "000").slice(0, 3);
  return whole * 1000 + Number.parseInt(frac, 10);
}

export function unitLabel(unit: UnitCode): string {
  switch (unit) {
    case "KG":
      return "kg";
    case "G":
      return "g";
    case "LITRE":
      return "L";
    case "PIECE":
      return "pc";
    case "DOZEN":
      return "doz";
    case "PACK":
      return "pack";
  }
}
