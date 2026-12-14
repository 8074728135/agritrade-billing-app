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
      marketplaceName: "Amazon Fresh Partner",
      listingId: "AF-TOM-500G",
      listingTitle: "Fresh Local Tomato (Grade A)",
      packSizeText: "500 g",
      pricePaise: 2400,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 3,
    },
    {
      marketplaceName: "Flipkart Grocery Feed",
      listingId: "FK-TOM-1KG",
      listingTitle: "Nattu Tomato Country Variety",
      packSizeText: "1 kg",
      pricePaise: 4600,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 30, // >24h -> triggers stale-data badge
    },
    {
      marketplaceName: "JioMart Partner",
      listingId: "JM-TOM-1KG",
      listingTitle: "Hybrid / Country Tomato",
      packSizeText: "1 kg",
      pricePaise: 4100,
      inStock: false, // out of stock test case
      isBrandedPack: true,
      hoursOld: 5,
    },
  ],
  "VEG-002": [
    {
      marketplaceName: "Amazon Fresh Partner",
      listingId: "AF-ONI-1KG",
      listingTitle: "Red Onion Nashik Select",
      packSizeText: "1 kg",
      pricePaise: 5200,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 4,
    },
    {
      marketplaceName: "Flipkart Grocery Feed",
      listingId: "FK-ONI-5KG",
      listingTitle: "Onion Economy Bulk Pack",
      packSizeText: "5 kg",
      pricePaise: 23500,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 28,
    },
    {
      marketplaceName: "JioMart Partner",
      listingId: "JM-ONI-1KG",
      listingTitle: "Red Onion Regular",
      packSizeText: "1 kg",
      pricePaise: null, // missing price test case
      inStock: true,
      isBrandedPack: true,
      hoursOld: 8,
    },
  ],
  "VEG-003": [
    {
      marketplaceName: "Amazon Fresh Partner",
      listingId: "AF-POT-1KG",
      listingTitle: "Fresh Potato Medium Pack",
      packSizeText: "1 kg",
      pricePaise: 3900,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 6,
    },
    {
      marketplaceName: "JioMart Partner",
      listingId: "JM-POT-5KG",
      listingTitle: "Agra Potato Value Bag",
      packSizeText: "5 kg",
      pricePaise: 17500,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 52, // 2 days ago
    },
  ],
  "GRN-001": [
    {
      marketplaceName: "Amazon Fresh Partner",
      listingId: "AF-RICE-5KG",
      listingTitle: "Kurnool Sona Masoori Raw Rice",
      packSizeText: "5 kg",
      pricePaise: 32500,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 10,
    },
    {
      marketplaceName: "Flipkart Grocery Feed",
      listingId: "FK-RICE-1KG",
      listingTitle: "Sona Masoori Everyday",
      packSizeText: "1 kg",
      pricePaise: 6600,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 12,
    },
  ],
  "GRN-002": [
    {
      marketplaceName: "Amazon Fresh Partner",
      listingId: "AF-TOOR-1KG",
      listingTitle: "Unpolished Toor Dal",
      packSizeText: "1 kg",
      pricePaise: 16200,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 2,
    },
    {
      marketplaceName: "JioMart Partner",
      listingId: "JM-TOOR-1KG",
      listingTitle: "Toor Dal Premium",
      packSizeText: "1 kg",
      pricePaise: 15500,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 36,
    },
  ],
  "OIL-001": [
    {
      marketplaceName: "Amazon Fresh Partner",
      listingId: "AF-OIL-1L",
      listingTitle: "Refined Sunflower Oil Pouch",
      packSizeText: "1 L",
      pricePaise: 14900,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 4,
    },
    {
      marketplaceName: "Flipkart Grocery Feed",
      listingId: "FK-OIL-1L",
      listingTitle: "Sunflower Cooking Oil",
      packSizeText: "1 L",
      pricePaise: 14500,
      inStock: true,
      isBrandedPack: true,
      hoursOld: 7,
    },
  ],
};

export class LicensedCatalogProvider implements PriceProvider {
  readonly providerName = "LicensedCatalogProvider";

  async fetchListingsForProducts(
    products: Array<{
      id: string;
      sku: string;
      nameEn: string;
      unit: UnitCode;
      isLoose: boolean;
    }>,
  ): Promise<Record<string, RawMarketplaceListing[]>> {
    const now = Date.now();
    const out: Record<string, RawMarketplaceListing[]> = {};

    for (const product of products) {
      const entries = LICENSED_FEED_CATALOG[product.sku];
      if (!entries) continue;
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
      unit: UnitCode;
      isLoose: boolean;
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
