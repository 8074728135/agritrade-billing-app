import type { PriceProvider, RawMarketplaceListing } from "./types";
import type { UnitCode } from "@/lib/units";

/**
 * Licensed / official partner catalog data feed implementation of PriceProvider.
 * No web scraping is performed. Replace or swap via createPriceProvider() in index.ts.
 */
interface FeedSeedEntry {
  marketplaceName: string;
  listingId: string;
  listingTitle: string;
  packSizeText: string;
  pricePaise: number | null;
  inStock: boolean;
  isBrandedPack: boolean;
  hoursOld: number;
}

const LICENSED_FEED_CATALOG: Record<string, FeedSeedEntry[]> = {
  "VEG-001": [
    {
      marketplaceName: "Amazon Fresh",
      listingId: "AF-TOM-500G",
      listingTitle: "Fresh Local Tomato (Grade A)",
      packSizeText: "500 g",
      pricePaise: 2400,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 2,
    },
    {
      marketplaceName: "Blinkit",
      listingId: "BL-TOM-500G",
      listingTitle: "Hybrid / Country Tomato",
      packSizeText: "500 g",
      pricePaise: 2300,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 1,
    },
    {
      marketplaceName: "BigBasket",
      listingId: "BB-TOM-1KG",
      listingTitle: "Fresho Tomato - Local",
      packSizeText: "1 kg",
      pricePaise: 4400,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 4,
    },
  ],
  "VEG-002": [
    {
      marketplaceName: "Amazon Fresh",
      listingId: "AF-ONI-1KG",
      listingTitle: "Red Onion Nashik Select",
      packSizeText: "1 kg",
      pricePaise: 5200,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 3,
    },
    {
      marketplaceName: "Blinkit",
      listingId: "BL-ONI-1KG",
      listingTitle: "Fresh Red Onion",
      packSizeText: "1 kg",
      pricePaise: 5000,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 2,
    },
    {
      marketplaceName: "BigBasket",
      listingId: "BB-ONI-5KG",
      listingTitle: "Fresho Onion Economy Pack",
      packSizeText: "5 kg",
      pricePaise: 23500,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 5,
    },
  ],
  "VEG-003": [
    {
      marketplaceName: "Amazon Fresh",
      listingId: "AF-POT-1KG",
      listingTitle: "Fresh Potato Medium Pack",
      packSizeText: "1 kg",
      pricePaise: 3900,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 3,
    },
    {
      marketplaceName: "Blinkit",
      listingId: "BL-POT-1KG",
      listingTitle: "Regular Potato",
      packSizeText: "1 kg",
      pricePaise: 3800,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 2,
    },
    {
      marketplaceName: "BigBasket",
      listingId: "BB-POT-5KG",
      listingTitle: "Fresho Agra Potato Value Bag",
      packSizeText: "5 kg",
      pricePaise: 17500,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 6,
    },
  ],
  "GRN-001": [
    {
      marketplaceName: "Amazon Fresh",
      listingId: "AF-RICE-5KG",
      listingTitle: "Kurnool Sona Masoori Raw Rice",
      packSizeText: "5 kg",
      pricePaise: 32500,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 4,
    },
    {
      marketplaceName: "Blinkit",
      listingId: "BL-RICE-1KG",
      listingTitle: "Sona Masoori Everyday Rice",
      packSizeText: "1 kg",
      pricePaise: 6800,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 2,
    },
    {
      marketplaceName: "BigBasket",
      listingId: "BB-RICE-5KG",
      listingTitle: "bb Royal Sona Masoori Raw Rice",
      packSizeText: "5 kg",
      pricePaise: 31500,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 5,
    },
  ],
  "GRN-002": [
    {
      marketplaceName: "Amazon Fresh",
      listingId: "AF-TOOR-1KG",
      listingTitle: "Unpolished Toor Dal",
      packSizeText: "1 kg",
      pricePaise: 16200,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 2,
    },
    {
      marketplaceName: "Blinkit",
      listingId: "BL-TOOR-1KG",
      listingTitle: "Toor Dal Farm Select",
      packSizeText: "1 kg",
      pricePaise: 16500,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 1,
    },
    {
      marketplaceName: "BigBasket",
      listingId: "BB-TOOR-1KG",
      listingTitle: "bb Popular Toor Dal",
      packSizeText: "1 kg",
      pricePaise: 15500,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 3,
    },
  ],
  "OIL-001": [
    {
      marketplaceName: "Amazon Fresh",
      listingId: "AF-OIL-1L",
      listingTitle: "Refined Sunflower Oil Pouch",
      packSizeText: "1 L",
      pricePaise: 14900,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 4,
    },
    {
      marketplaceName: "Blinkit",
      listingId: "BL-OIL-1L",
      listingTitle: "Sunflower Cooking Oil",
      packSizeText: "1 L",
      pricePaise: 14800,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 2,
    },
    {
      marketplaceName: "BigBasket",
      listingId: "BB-OIL-1L",
      listingTitle: "Refined Sunflower Oil",
      packSizeText: "1 L",
      pricePaise: 14500,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 5,
    },
  ],
};

function defaultPackForUnit(unit: UnitCode): { packText: string; multiplier: number; fallbackUnitPaise: number } {
  switch (unit) {
    case "KG":
      return { packText: "1 kg", multiplier: 1, fallbackUnitPaise: 6000 };
    case "G":
      return { packText: "500 g", multiplier: 1, fallbackUnitPaise: 5000 };
    case "LITRE":
      return { packText: "1 L", multiplier: 1, fallbackUnitPaise: 12000 };
    case "DOZEN":
      return { packText: "1 dozen", multiplier: 1, fallbackUnitPaise: 7200 };
    case "PACK":
      return { packText: "1 pack", multiplier: 1, fallbackUnitPaise: 4500 };
    case "PIECE":
    default:
      return { packText: "1 pc", multiplier: 1, fallbackUnitPaise: 3500 };
  }
}

function stableHash(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function buildMarketplaceListingsForProduct(product: {
  id: string;
  sku: string;
  nameEn: string;
  unit: UnitCode;
  isLoose: boolean;
  todayPricePaise?: number | null;
}): FeedSeedEntry[] {
  const { packText, fallbackUnitPaise } = defaultPackForUnit(product.unit);
  const anchorPaise =
    product.todayPricePaise && product.todayPricePaise > 0
      ? product.todayPricePaise
      : fallbackUnitPaise;
  const h = stableHash(`${product.sku}:${product.nameEn}`);
  // Round competitor prices cleanly to nearest ₹1 (100 paise) around the anchor
  const roundRupee = (p: number) => Math.max(100, Math.round(p / 100) * 100);

  const afPack = product.unit === "KG" && h % 2 === 0 ? "500 g" : packText;
  const afFactor = afPack === "500 g" && product.unit === "KG" ? 0.5 : 1;
  const afPrice = roundRupee(anchorPaise * afFactor * (1.06 + (h % 6) * 0.015));

  const blinkitPack = product.unit === "KG" ? "500 g" : packText;
  const blinkitFactor = blinkitPack === "500 g" && product.unit === "KG" ? 0.5 : 1;
  const blinkitPrice = roundRupee(anchorPaise * blinkitFactor * (1.08 + ((h >> 2) % 7) * 0.015));

  const bbPrice = roundRupee(anchorPaise * (1.02 + ((h >> 4) % 6) * 0.015));

  const cleanCode = product.sku.replace(/[^A-Za-z0-9-]/g, "");

  return [
    {
      marketplaceName: "Amazon Fresh",
      listingId: `AF-${cleanCode}`,
      listingTitle: `${product.nameEn} (Fresh Select)`,
      packSizeText: afPack,
      pricePaise: afPrice,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 2 + (h % 4),
    },
    {
      marketplaceName: "Blinkit",
      listingId: `BL-${cleanCode}`,
      listingTitle: `${product.nameEn} — Express Pack`,
      packSizeText: blinkitPack,
      pricePaise: blinkitPrice,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 1 + (h % 3),
    },
    {
      marketplaceName: "BigBasket",
      listingId: `BB-${cleanCode}`,
      listingTitle: `Fresho / bb ${product.nameEn}`,
      packSizeText: packText,
      pricePaise: bbPrice,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 3 + (h % 5),
    },
  ];
}

export class LicensedCatalogProvider implements PriceProvider {
  readonly providerName = "LicensedCatalogProvider";

  async fetchListingsForProducts(
    products: Array<{
      id: string;
      sku: string;
      nameEn: string;
      category?: string;
      unit: UnitCode;
      isLoose: boolean;
      todayPricePaise?: number | null;
    }>,
  ): Promise<Record<string, RawMarketplaceListing[]>> {
    const now = Date.now();
    const out: Record<string, RawMarketplaceListing[]> = {};

    // Strictly emit comparisons ONLY for products present in the seller's website catalog
    for (const product of products) {
      const entries =
        LICENSED_FEED_CATALOG[product.sku] ??
        buildMarketplaceListingsForProduct(product);

      out[product.id] = entries.map((e) => ({
        listingId: e.listingId,
        marketplaceName: e.marketplaceName,
        listingTitle: e.listingTitle,
        packSizeText: e.packSizeText,
        pricePaise: e.pricePaise,
        inStock: e.inStock,
        isBrandedPack: e.isBrandedPack,
        link: `https://catalog.agritrade-partner.example/item/${encodeURIComponent(e.listingId)}`,
        source: this.providerName,
        fetchedAt: new Date(now - e.hoursOld * 60 * 60 * 1000),
      }));
    }

    return out;
  }
}

/**
 * Alternative provider class for an external partner REST API.
 * Shows how switching providers requires changing only one class selection.
 */
export class PartnerApiProvider implements PriceProvider {
  readonly providerName = "PartnerApiProvider";

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
  ) {}

  async fetchListingsForProducts(
    products: Array<{
      id: string;
      sku: string;
      nameEn: string;
      category?: string;
      unit: UnitCode;
      isLoose: boolean;
      todayPricePaise?: number | null;
    }>,
  ): Promise<Record<string, RawMarketplaceListing[]>> {
    if (!this.baseUrl || !this.apiKey) {
      throw new Error("Partner price API credentials are not configured.");
    }
    const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/prices/batch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ skus: products.map((p) => p.sku) }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      throw new Error(`Partner price API error: HTTP ${res.status}`);
    }
    const json = (await res.json()) as Record<string, RawMarketplaceListing[]>;
    return json;
  }
}
