import type { UnitCode } from "@/lib/units";

export interface RawMarketplaceListing {
  listingId: string;
  marketplaceName: string;
  listingTitle: string;
  packSizeText: string;
  pricePaise: number | null; // null represents missing price from provider
  inStock: boolean;
  isBrandedPack: boolean;
  link: string;
  source: string;
  fetchedAt: Date;
}

export interface NormalizedPriceResult {
  listingId: string;
  marketplace: string;
  listingTitle: string;
  packSize: string;
  unit: UnitCode;
  packBaseUnits: number;
  pricePaise: number | null;
  pricePerBaseUnitPaise: number | null; // per kg, per litre, or per piece in integer paise
  isBrandedPack: boolean;
  inStock: boolean;
  link: string;
  source: string;
  fetchedAt: string;
  matchConfidence: number;
}

export interface PriceProvider {
  readonly providerName: string;
  fetchListingsForProducts(
    products: Array<{
      id: string;
      sku: string;
      nameEn: string;
      category?: string;
      unit: UnitCode;
      isLoose: boolean;
      todayPricePaise?: number | null;
    }>,
  ): Promise<Record<string, RawMarketplaceListing[]>>;
}
