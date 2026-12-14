import type { UnitCode } from "@/lib/units";

export interface ParsedPack {
  packSizeLabel: string;
  packSizeThousandths: number;
  unit: UnitCode;
  /** Weight in grams, volume in ml, or count in pieces. */
  packBaseUnits: number;
  dimension: "WEIGHT" | "VOLUME" | "COUNT";
}

function divRoundHalfUp(numerator: bigint, denominator: bigint): number {
  const q = numerator / denominator;
  const r = numerator % denominator;
  return Number(r * BigInt(2) >= denominator ? q + BigInt(1) : q);
}

/**
 * Parse pack strings like "500 g", "1 kg", "5 kg", "250 ml", "1 L", "1 dozen", "6 pcs".
 */
export function parsePackSize(raw: string): ParsedPack {
  const cleaned = raw.trim().toLowerCase();
  const match = /^(\d+(?:\.\d+)?)\s*(kg|g|gm|grams?|l|lt|litre|liter|ml|doz|dozen|pcs?|pieces?|pack)$/.exec(
    cleaned,
  );
  if (!match) {
    return {
      packSizeLabel: raw.trim() || "1 pack",
      packSizeThousandths: 1000,
      unit: "PACK",
      packBaseUnits: 1,
      dimension: "COUNT",
    };
  }

  const numParts = match[1].split(".");
  const whole = Number.parseInt(numParts[0], 10);
  const frac = ((numParts[1] ?? "") + "000").slice(0, 3);
  const thousandths = whole * 1000 + Number.parseInt(frac, 10);
  const token = match[2];

  if (token === "kg") {
    return {
      packSizeLabel: `${match[1]} kg`,
      packSizeThousandths: thousandths,
      unit: "KG",
      packBaseUnits: thousandths, // 1 kg = 1000 g
      dimension: "WEIGHT",
    };
  }
  if (token === "g" || token === "gm" || token.startsWith("gram")) {
    return {
      packSizeLabel: `${match[1]} g`,
      packSizeThousandths: thousandths,
      unit: "G",
      packBaseUnits: Math.round(thousandths / 1000),
      dimension: "WEIGHT",
    };
  }
  if (token === "l" || token === "lt" || token === "litre" || token === "liter") {
    return {
      packSizeLabel: `${match[1]} L`,
      packSizeThousandths: thousandths,
      unit: "LITRE",
      packBaseUnits: thousandths, // 1 L = 1000 ml
      dimension: "VOLUME",
    };
  }
  if (token === "ml") {
    return {
      packSizeLabel: `${match[1]} ml`,
      packSizeThousandths: thousandths,
      unit: "LITRE",
      packBaseUnits: Math.round(thousandths / 1000),
      dimension: "VOLUME",
    };
  }
  if (token === "doz" || token === "dozen") {
    return {
      packSizeLabel: `${match[1]} dozen`,
      packSizeThousandths: thousandths,
      unit: "DOZEN",
      packBaseUnits: Math.round((thousandths * 12) / 1000),
      dimension: "COUNT",
    };
  }
  return {
    packSizeLabel: `${match[1]} ${token}`,
    packSizeThousandths: thousandths,
    unit: "PIECE",
    packBaseUnits: Math.max(1, Math.round(thousandths / 1000)),
    dimension: "COUNT",
  };
}

/**
 * Convert a listing's price in integer paise into a per-kg, per-litre, or per-piece price
 * (integer paise) using exact BigInt half-up rounding.
 */
export function computePerNormalizedUnitPricePaise(
  pricePaise: number,
  packSizeText: string,
): { perUnitPaise: number; normalizedLabel: "kg" | "L" | "pc"; parsed: ParsedPack } {
  if (!Number.isSafeInteger(pricePaise) || pricePaise < 0) {
    throw new Error(`pricePaise must be a non-negative integer, got ${pricePaise}`);
  }
  const parsed = parsePackSize(packSizeText);
  if (parsed.packBaseUnits <= 0) {
    throw new Error(`Invalid packBaseUnits for "${packSizeText}"`);
  }

  if (parsed.dimension === "WEIGHT") {
    // Target: per 1 kg (1000 g)
    const perKgPaise = divRoundHalfUp(
      BigInt(pricePaise) * BigInt(1000),
      BigInt(parsed.packBaseUnits),
    );
    return { perUnitPaise: perKgPaise, normalizedLabel: "kg", parsed };
  }

  if (parsed.dimension === "VOLUME") {
    // Target: per 1 L (1000 ml)
    const perLitrePaise = divRoundHalfUp(
      BigInt(pricePaise) * BigInt(1000),
      BigInt(parsed.packBaseUnits),
    );
    return { perUnitPaise: perLitrePaise, normalizedLabel: "L", parsed };
  }

  // Target: per 1 piece
  const perPiecePaise = divRoundHalfUp(BigInt(pricePaise), BigInt(parsed.packBaseUnits));
  return { perUnitPaise: perPiecePaise, normalizedLabel: "pc", parsed };
}

/**
 * Convert seller's own unit price into the same per-kg / per-L / per-pc baseline.
 */
export function sellerPriceToNormalizedUnitPaise(
  sellingPricePaise: number,
  sellerUnit: UnitCode,
): { perUnitPaise: number; normalizedLabel: "kg" | "L" | "pc" } {
  switch (sellerUnit) {
    case "KG":
      return { perUnitPaise: sellingPricePaise, normalizedLabel: "kg" };
    case "G":
      return { perUnitPaise: sellingPricePaise * 1000, normalizedLabel: "kg" };
    case "LITRE":
      return { perUnitPaise: sellingPricePaise, normalizedLabel: "L" };
    case "DOZEN":
      return {
        perUnitPaise: divRoundHalfUp(BigInt(sellingPricePaise), BigInt(12)),
        normalizedLabel: "pc",
      };
    case "PIECE":
    case "PACK":
      return { perUnitPaise: sellingPricePaise, normalizedLabel: "pc" };
  }
}

export function computeTitleMatchConfidence(sellerName: string, listingTitle: string): number {
  const stopWords = new Set(["fresh", "pack", "loose", "kg", "g", "l", "ml", "indian", "premium", "organic"]);
  const tokenize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !stopWords.has(t));

  const a = tokenize(sellerName);
  const b = new Set(tokenize(listingTitle));
  if (a.length === 0 || b.size === 0) return 50;

  let hits = 0;
  for (const token of a) {
    if (b.has(token)) hits += 1;
  }
  const score = Math.round((hits / Math.max(a.length, 1)) * 100);
  return Math.max(35, Math.min(98, score));
}

export function formatDataAge(fetchedAt: Date, now: Date = new Date()): {
  isStale: boolean;
  ageLabel: string;
} {
  const diffMs = Math.max(0, now.getTime() - fetchedAt.getTime());
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const isStale = hours >= 24;
  if (hours < 1) {
    const mins = Math.max(1, Math.floor(diffMs / (1000 * 60)));
    return { isStale: false, ageLabel: `${mins}m ago` };
  }
  if (hours < 24) {
    return { isStale: false, ageLabel: `${hours}h ago` };
  }
  const days = Math.floor(hours / 24);
  return {
    isStale,
    ageLabel: days === 1 ? "1 day ago" : `${days} days ago`,
  };
}
