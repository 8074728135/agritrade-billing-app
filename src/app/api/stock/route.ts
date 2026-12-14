import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { publishStoreEvent } from "@/lib/realtime";
import {
  parseQuantityInputToThousandths,
  quantityThousandthsToBaseUnits,
  type UnitCode,
} from "@/lib/units";

const StockMovementSchema = z.object({
  productId: z.string().min(1),
  reason: z.enum(["PURCHASE", "WASTAGE", "ADJUSTMENT"]),
  quantityText: z.string().trim().min(1, "Quantity is required."),
  direction: z.enum(["IN", "OUT"]).optional().default("IN"),
  reference: z.string().trim().max(120).optional().default(""),
});

export async function GET() {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [products, grouped, recentMovements] = await Promise.all([
    prisma.product.findMany({
      where: { sellerId: seller.id, isActive: true },
      orderBy: [{ category: "asc" }, { nameEn: "asc" }],
    }),
    prisma.stockMovement.groupBy({
      by: ["productId"],
      where: { sellerId: seller.id },
      _sum: { changeBaseUnits: true },
    }),
    prisma.stockMovement.findMany({
      where: { sellerId: seller.id },
      include: {
        product: {
          select: { nameEn: true, nameTa: true, nameTe: true, nameHi: true, unit: true, sku: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
  ]);

  const sumMap = new Map(grouped.map((g) => [g.productId, g._sum.changeBaseUnits ?? 0]));

  const stockRows = products.map((p) => {
    const currentBaseUnits = sumMap.get(p.id) ?? 0;
    return {
      productId: p.id,
      sku: p.sku,
      nameEn: p.nameEn,
      nameTa: p.nameTa,
      nameTe: p.nameTe,
      nameHi: p.nameHi,
      category: p.category,
      unit: p.unit,
      baseUnit: p.baseUnit,
      currentBaseUnits,
      lowStockThresholdBase: p.lowStockThresholdBase,
      isLowStock: currentBaseUnits <= p.lowStockThresholdBase,
    };
  });

  return NextResponse.json({
    stockRows,
    lowStockRows: stockRows.filter((r) => r.isLowStock),
    recentMovements,
  });
}

export async function POST(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = StockMovementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid stock movement." },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const product = await prisma.product.findFirst({
      where: { id: d.productId, sellerId: seller.id },
    });
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const qtyThousandths = parseQuantityInputToThousandths(
      d.quantityText,
      product.unit as UnitCode,
    );
    if (qtyThousandths <= 0) {
      return NextResponse.json({ error: "Quantity must be greater than zero." }, { status: 400 });
    }

    const absBaseUnits = quantityThousandthsToBaseUnits(
      qtyThousandths,
      product.unit as UnitCode,
    );
    const sign =
      d.reason === "WASTAGE" ? -1 : d.reason === "PURCHASE" ? 1 : d.direction === "OUT" ? -1 : 1;

    const movement = await prisma.stockMovement.create({
      data: {
        sellerId: seller.id,
        productId: product.id,
        changeBaseUnits: sign * absBaseUnits,
        reason: d.reason,
        reference: d.reference || null,
      },
    });

    await publishStoreEvent({
      type: "stock:updated",
      sellerId: seller.id,
    });

    return NextResponse.json({ ok: true, movement }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to record stock movement." }, { status: 500 });
  }
}
