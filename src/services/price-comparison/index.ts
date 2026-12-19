import { prisma } from "@/lib/prisma";
import type { UnitCode } from "@/lib/units";
import { LicensedCatalogProvider, PartnerApiProvider } from "./licensed-provider";
import { computePerNormalizedUnitPricePaise, computeTitleMatchConfidence } from "./normaliser";
import type { PriceProvider } from "./types";

/**
 * Single factory to switch PriceProvider implementations (Prompt 11).
 * Changing providers requires changing only this single class instantiation.
 */
export function createPriceProvider(): PriceProvider | null {
  const mode = process.env.PRICE_PROVIDER_MODE || "licensed_catalog";
  if (mode === "disabled") {
    return null;
  }
  if (mode === "partner_api") {
    return new PartnerApiProvider(
      process.env.PARTNER_PRICE_API_URL || "",
      process.env.PARTNER_PRICE_API_KEY || "",
    );
  }
  return new LicensedCatalogProvider();
}

const refreshCooldownBySeller = new Map<string, number>();
const REFRESH_COOLDOWN_MS = 30 * 1000; // Rate-limit on-demand refreshes per seller

export async function refreshExternalPricesForSeller(
  sellerId: string,
  bypassRateLimit = false,
): Promise<{
  ok: boolean;
  refreshedCount: number;
  error?: string;
  rateLimited?: boolean;
}> {
  const mode = process.env.PRICE_PROVIDER_MODE || "licensed_catalog";
  const cooldownMs = mode === "partner_api" ? REFRESH_COOLDOWN_MS : 0;
  const now = Date.now();
  const lastRefresh = refreshCooldownBySeller.get(sellerId) ?? 0;
  if (!bypassRateLimit && cooldownMs > 0 && now - lastRefresh < cooldownMs) {
    return {
      ok: false,
      refreshedCount: 0,
      rateLimited: true,
      error: "Please wait a few seconds before refreshing marketplace prices again.",
    };
  }

  const provider = createPriceProvider();
  if (!provider) {
    return {
      ok: false,
      refreshedCount: 0,
      error: "Price comparison provider is currently disabled.",
    };
  }

  try {
    const products = await prisma.product.findMany({
      where: { sellerId, isActive: true },
      select: {
        id: true,
        sku: true,
        nameEn: true,
        category: true,
        unit: true,
        isLoose: true,
        dailyPrices: {
          orderBy: { date: "desc" },
          take: 1,
          select: { sellingPricePaise: true },
        },
      },
    });

    const activeIds = products.map((p) => p.id);
    // Keep external comparisons strictly limited to active products on this website
    await prisma.externalPrice.deleteMany({
      where: {
        sellerId,
        ...(activeIds.length > 0 ? { productId: { notIn: activeIds } } : {}),
      },
    });

    const rawByProduct = await provider.fetchListingsForProducts(
      products.map((p) => ({
        id: p.id,
        sku: p.sku,
        nameEn: p.nameEn,
        category: p.category,
        unit: p.unit as UnitCode,
        isLoose: p.isLoose,
        todayPricePaise: p.dailyPrices[0]?.sellingPricePaise ?? null,
      })),
    );

    let count = 0;

    for (const product of products) {
      const listings = rawByProduct[product.id] ?? [];
      if (listings.length === 0) continue;

      await prisma.externalPrice.deleteMany({
        where: { sellerId, productId: product.id },
      });

      for (const listing of listings) {
        const hasValidPrice =
          listing.pricePaise !== null && Number.isSafeInteger(listing.pricePaise);

        const norm = hasValidPrice
          ? computePerNormalizedUnitPricePaise(listing.pricePaise!, listing.packSizeText)
          : {
              perUnitPaise: 0,
              parsed: computePerNormalizedUnitPricePaise(100, listing.packSizeText).parsed,
            };

        await prisma.externalPrice.create({
          data: {
            sellerId,
            productId: product.id,
            marketplaceName: listing.marketplaceName,
            listingTitle: listing.listingTitle,
            packSizeLabel: norm.parsed.packSizeLabel,
            packSizeThousandths: norm.parsed.packSizeThousandths,
            unit: norm.parsed.unit,
            packBaseUnits: norm.parsed.packBaseUnits,
            pricePaise: hasValidPrice ? listing.pricePaise! : -1, // -1 denotes missing price from provider
            pricePerBaseUnitPaise: hasValidPrice ? norm.perUnitPaise : -1,
            isBrandedPack: listing.isBrandedPack,
            inStock: listing.inStock,
            link: listing.link,
            source: listing.source,
            fetchedAt: listing.fetchedAt,
          },
        });

        const confidence = computeTitleMatchConfidence(product.nameEn, listing.listingTitle);
        const autoConfirmed = confidence >= 80;

        await prisma.productMatch.upsert({
          where: {
            sellerId_productId_marketplaceName_listingId: {
              sellerId,
              productId: product.id,
              marketplaceName: listing.marketplaceName,
              listingId: listing.listingId,
            },
          },
          create: {
            sellerId,
            productId: product.id,
            marketplaceName: listing.marketplaceName,
            listingId: listing.listingId,
            listingTitle: listing.listingTitle,
            matchConfidence: confidence,
            confirmedBySeller: autoConfirmed,
          },
          update: {
            listingTitle: listing.listingTitle,
            matchConfidence: confidence,
          },
        });

        count += 1;
      }
    }

    refreshCooldownBySeller.set(sellerId, now);
    return { ok: true, refreshedCount: count };
  } catch (err) {
    // Fault-isolated: log error and return clean failure without throwing into billing
    console.error("[PriceComparison] Provider error:", err);
    return {
      ok: false,
      refreshedCount: 0,
      error: "Comparison provider unavailable. Billing continues normally.",
    };
  }
}
