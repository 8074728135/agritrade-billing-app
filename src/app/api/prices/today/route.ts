import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { getIstDateOnly } from "@/lib/date-ist";
import { publishStoreEvent } from "@/lib/realtime";

function utcDateOnly(offsetDays = 0): Date {
  return getIstDateOnly(offsetDays);
}

const BulkPriceSchema = z.object({
  prices: z
    .array(
      z.object({
        productId: z.string().min(1),
        sellingPricePaise: z.number().int().min(0),
        source: z.enum(["MANUAL", "IMPORT"]).optional().default("MANUAL"),
      }),
    )
    .min(1),
});

export async function PUT(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = BulkPriceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid price entries." }, { status: 400 });
    }

    const today = utcDateOnly(0);
    const productIds = parsed.data.prices.map((p) => p.productId);
    const owned = await prisma.product.findMany({
      where: { sellerId: seller.id, id: { in: productIds } },
      select: { id: true },
    });
    const ownedSet = new Set(owned.map((o) => o.id));

    await prisma.$transaction(async (tx) => {
      for (const entry of parsed.data.prices) {
        if (!ownedSet.has(entry.productId)) {
          throw new Error("Cross-seller product reference rejected.");
        }
        await tx.dailyPrice.upsert({
          where: {
            productId_date: {
              productId: entry.productId,
              date: today,
            },
          },
          create: {
            sellerId: seller.id,
            productId: entry.productId,
            date: today,
            sellingPricePaise: entry.sellingPricePaise,
            source: entry.source,
          },
          update: {
            sellingPricePaise: entry.sellingPricePaise,
            source: entry.source,
          },
        });
      }
    });

    await publishStoreEvent({
      type: "price:updated",
      sellerId: seller.id,
      message: `Updated ${parsed.data.prices.length} daily price(s)`,
    });

    return NextResponse.json({ ok: true, updatedCount: parsed.data.prices.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save prices.";
    const status = message.includes("Cross-seller") ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST() {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = utcDateOnly(0);
  const yesterday = utcDateOnly(-1);

  const yPrices = await prisma.dailyPrice.findMany({
    where: { sellerId: seller.id, date: yesterday },
  });

  if (yPrices.length === 0) {
    return NextResponse.json({ ok: true, copiedCount: 0 });
  }

  await prisma.$transaction(async (tx) => {
    for (const yp of yPrices) {
      await tx.dailyPrice.upsert({
        where: { productId_date: { productId: yp.productId, date: today } },
        create: {
          sellerId: seller.id,
          productId: yp.productId,
          date: today,
          sellingPricePaise: yp.sellingPricePaise,
          source: "MANUAL",
        },
        update: {
          sellingPricePaise: yp.sellingPricePaise,
          source: "MANUAL",
        },
      });
    }
  });

  await publishStoreEvent({
    type: "price:updated",
    sellerId: seller.id,
    message: `Copied ${yPrices.length} yesterday price(s)`,
  });

  return NextResponse.json({ ok: true, copiedCount: yPrices.length });
}
