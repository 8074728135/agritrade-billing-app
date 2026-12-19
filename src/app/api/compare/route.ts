import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { refreshExternalPricesForSeller } from "@/services/price-comparison";
import { formatDataAge, sellerPriceToNormalizedUnitPaise } from "@/services/price-comparison/normaliser";
import type { UnitCode } from "@/lib/units";

import { getIstDateOnly } from "@/lib/date-ist";

function utcToday(): Date {
  return getIstDateOnly(0);
}

export async function GET() {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const today = utcToday();
    const [products, cachedPrices, matches] = await Promise.all([
      prisma.product.findMany({
        where: { sellerId: seller.id, isActive: true },
        orderBy: [{ category: "asc" }, { nameEn: "asc" }],
        include: {
          dailyPrices: {
            where: { date: { lte: today } },
            orderBy: { date: "desc" },
            take: 1,
          },
        },
      }),
      prisma.externalPrice.findMany({
        where: { sellerId: seller.id },
        orderBy: { marketplaceName: "asc" },
      }),
      prisma.productMatch.findMany({
        where: { sellerId: seller.id },
      }),
    ]);

    const matchMap = new Map(
      matches.map((m) => [`${m.productId}::${m.marketplaceName}::${m.listingTitle}`, m]),
    );

    const rows = products.map((product) => {
      const sellerPricePaise = product.dailyPrices[0]?.sellingPricePaise ?? null;
      const sellerNorm =
        sellerPricePaise !== null
          ? sellerPriceToNormalizedUnitPaise(sellerPricePaise, product.unit as UnitCode)
          : null;

      const listings = cachedPrices
        .filter((ep) => ep.productId === product.id)
        .map((ep) => {
          const age = formatDataAge(ep.fetchedAt);
          const hasPrice = ep.pricePaise >= 0 && ep.pricePerBaseUnitPaise >= 0;
          const diffPaise =
            hasPrice && sellerNorm ? sellerNorm.perUnitPaise - ep.pricePerBaseUnitPaise : null;
          const match = matchMap.get(`${ep.productId}::${ep.marketplaceName}::${ep.listingTitle}`);

          return {
            id: ep.id,
            marketplace: ep.marketplaceName,
            listingTitle: ep.listingTitle,
            packSize: ep.packSizeLabel,
            unit: ep.unit,
            pricePaise: hasPrice ? ep.pricePaise : null,
            pricePerBaseUnitPaise: hasPrice ? ep.pricePerBaseUnitPaise : null,
            inStock: ep.inStock,
            isBrandedPack: ep.isBrandedPack,
            looseVsBrandedWarning: product.isLoose && ep.isBrandedPack,
            link: ep.link,
            source: ep.source,
            fetchedAt: ep.fetchedAt.toISOString(),
            isStale: age.isStale,
            ageLabel: age.ageLabel,
            diffPaise,
            matchId: match?.id ?? null,
            matchConfidence: match?.matchConfidence ?? 75,
            confirmedBySeller: match?.confirmedBySeller ?? false,
          };
        });

      return {
        productId: product.id,
        sku: product.sku,
        nameEn: product.nameEn,
        nameTa: product.nameTa,
        nameTe: product.nameTe,
        nameHi: product.nameHi,
        category: product.category,
        imageUrl: product.imageUrl ?? null,
        unit: product.unit,
        isLoose: product.isLoose,
        sellerPricePaise,
        sellerNormalizedPerUnitPaise: sellerNorm?.perUnitPaise ?? null,
        normalizedLabel: sellerNorm?.normalizedLabel ?? "kg",
        listings,
      };
    });

    return NextResponse.json({
      ok: true,
      providerStatus: process.env.PRICE_PROVIDER_MODE === "disabled" ? "disabled" : "ok",
      items: rows,
    });
  } catch (err) {
    console.error("Compare GET error:", err);
    return NextResponse.json(
      {
        ok: false,
        providerStatus: "error",
        error: "Comparison service temporarily unavailable. Billing is unaffected.",
        items: [],
      },
      { status: 200 }, // Graceful degradation so UI renders clear error state
    );
  }
}

export async function POST() {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await refreshExternalPricesForSeller(seller.id, false);
  if (result.rateLimited) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 429 });
  }
  return NextResponse.json(result, { status: result.ok ? 200 : 503 });
}

export async function PATCH(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const schema = z.object({ matchId: z.string().min(1), confirmed: z.boolean().default(true) });
  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid match confirmation payload." }, { status: 400 });
  }

  const existing = await prisma.productMatch.findFirst({
    where: { id: parsed.data.matchId, sellerId: seller.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Match record not found." }, { status: 404 });
  }

  const updated = await prisma.productMatch.update({
    where: { id: existing.id },
    data: { confirmedBySeller: parsed.data.confirmed },
  });

  return NextResponse.json({ ok: true, match: updated });
}
