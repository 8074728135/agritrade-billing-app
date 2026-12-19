import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { getBaseUnit, quantityThousandthsToBaseUnits, type UnitCode } from "@/lib/units";
import { ALLOWED_GST_BPS } from "@/lib/gst-config";
import { getIstDateOnly } from "@/lib/date-ist";
import { publishStoreEvent } from "@/lib/realtime";
import { OptionalProductImageSchema } from "@/lib/upi-and-media";

function utcDateOnly(offsetDays = 0): Date {
  return getIstDateOnly(offsetDays);
}

const ProductCreateSchema = z.object({
  sku: z.string().trim().min(2).max(24).toUpperCase().optional(),
  nameEn: z.string().trim().min(2, "English product name is required."),
  nameTa: z.string().trim().optional().default(""),
  nameTe: z.string().trim().optional().default(""),
  nameHi: z.string().trim().optional().default(""),
  category: z.string().trim().min(2, "Category is required."),
  imageUrl: OptionalProductImageSchema,
  unit: z.enum(["KG", "G", "LITRE", "PIECE", "DOZEN", "PACK"]),
  hsnCode: z.string().trim().regex(/^\d{4,8}$/, "HSN code must be 4 to 8 digits."),
  gstRateBps: z
    .number()
    .int()
    .refine((v) => ALLOWED_GST_BPS.has(v), "Invalid GST slab."),
  isLoose: z.boolean().default(true),
  lowStockThresholdBase: z.number().int().min(0).default(5000),
  initialPricePaise: z.number().int().min(0).optional(),
  initialStockThousandths: z.number().int().min(0).optional(),
});

export async function GET(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  const category = (searchParams.get("category") ?? "").trim();
  const includeHidden = searchParams.get("includeHidden") === "true";

  const today = utcDateOnly(0);
  const yesterday = utcDateOnly(-1);

  const products = await prisma.product.findMany({
    where: {
      sellerId: seller.id,
      ...(includeHidden ? {} : { isActive: true }),
      ...(category && category !== "ALL" ? { category } : {}),
      ...(q
        ? {
            OR: [
              { nameEn: { contains: q, mode: "insensitive" } },
              { nameTa: { contains: q, mode: "insensitive" } },
              { nameTe: { contains: q, mode: "insensitive" } },
              { nameHi: { contains: q, mode: "insensitive" } },
              { sku: { contains: q, mode: "insensitive" } },
              { hsnCode: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ category: "asc" }, { nameEn: "asc" }],
    include: {
      dailyPrices: {
        where: { date: { in: [today, yesterday] } },
        orderBy: { date: "desc" },
      },
    },
  });

  const stockAgg = await prisma.stockMovement.groupBy({
    by: ["productId"],
    where: { sellerId: seller.id },
    _sum: { changeBaseUnits: true },
  });
  const stockMap = new Map(stockAgg.map((s) => [s.productId, s._sum.changeBaseUnits ?? 0]));

  const items = products.map((p) => {
    const todayPrice = p.dailyPrices.find((dp) => dp.date.getTime() === today.getTime()) ?? null;
    const yesterdayPrice = p.dailyPrices.find((dp) => dp.date.getTime() === yesterday.getTime()) ?? null;
    return {
      id: p.id,
      sku: p.sku,
      nameEn: p.nameEn,
      nameTa: p.nameTa,
      nameTe: p.nameTe,
      nameHi: p.nameHi,
      category: p.category,
      imageUrl: p.imageUrl ?? null,
      unit: p.unit,
      baseUnit: p.baseUnit,
      hsnCode: p.hsnCode,
      gstRateBps: p.gstRateBps,
      isLoose: p.isLoose,
      lowStockThresholdBase: p.lowStockThresholdBase,
      isActive: p.isActive,
      todayPricePaise: todayPrice?.sellingPricePaise ?? null,
      todayPriceSource: todayPrice?.source ?? null,
      todayPriceUpdatedAt: todayPrice?.updatedAt ?? null,
      yesterdayPricePaise: yesterdayPrice?.sellingPricePaise ?? null,
      currentStockBaseUnits: stockMap.get(p.id) ?? 0,
    };
  });

  return NextResponse.json({ products: items });
}

export async function POST(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = ProductCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid product data." },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const sku = d.sku || `SKU-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    const baseUnit = getBaseUnit(d.unit as UnitCode);

    const created = await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sellerId: seller.id,
          sku,
          nameEn: d.nameEn,
          nameTa: d.nameTa || d.nameEn,
          nameTe: d.nameTe || d.nameEn,
          nameHi: d.nameHi || d.nameEn,
          category: d.category,
          imageUrl: d.imageUrl || null,
          unit: d.unit,
          baseUnit,
          hsnCode: d.hsnCode,
          gstRateBps: d.gstRateBps,
          isLoose: d.isLoose,
          lowStockThresholdBase: d.lowStockThresholdBase,
          isActive: true,
        },
      });

      if (typeof d.initialPricePaise === "number" && d.initialPricePaise >= 0) {
        await tx.dailyPrice.create({
          data: {
            sellerId: seller.id,
            productId: product.id,
            date: utcDateOnly(0),
            sellingPricePaise: d.initialPricePaise,
            source: "MANUAL",
          },
        });
      }

      if (typeof d.initialStockThousandths === "number" && d.initialStockThousandths > 0) {
        const openingBase = quantityThousandthsToBaseUnits(
          d.initialStockThousandths,
          d.unit as UnitCode,
        );
        if (openingBase > 0) {
          await tx.stockMovement.create({
            data: {
              sellerId: seller.id,
              productId: product.id,
              changeBaseUnits: openingBase,
              reason: "PURCHASE",
              reference: "Opening Stock",
            },
          });
        }
      }

      return product;
    });

    await publishStoreEvent({
      type: "product:updated",
      sellerId: seller.id,
      message: `Added product ${created.nameEn}`,
    });

    return NextResponse.json({ ok: true, product: created }, { status: 201 });
  } catch (err) {
    console.error("Create product error:", err);
    return NextResponse.json({ error: "Failed to create product (SKU may already exist)." }, { status: 400 });
  }
}
