import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { getBaseUnit, type UnitCode } from "@/lib/units";
import { ALLOWED_GST_BPS } from "@/lib/gst-config";
import { publishStoreEvent } from "@/lib/realtime";
import { OptionalProductImageSchema } from "@/lib/upi-and-media";

const ProductPatchSchema = z.object({
  nameEn: z.string().trim().min(2).optional(),
  nameTa: z.string().trim().optional(),
  nameTe: z.string().trim().optional(),
  nameHi: z.string().trim().optional(),
  category: z.string().trim().min(2).optional(),
  imageUrl: OptionalProductImageSchema,
  unit: z.enum(["KG", "G", "LITRE", "PIECE", "DOZEN", "PACK"]).optional(),
  hsnCode: z.string().trim().regex(/^\d{4,8}$/).optional(),
  gstRateBps: z.number().int().refine((v) => ALLOWED_GST_BPS.has(v)).optional(),
  isLoose: z.boolean().optional(),
  lowStockThresholdBase: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await prisma.product.findFirst({
    where: { id, sellerId: seller.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = ProductPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid product update." },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const updated = await prisma.product.update({
      where: { id: existing.id },
      data: {
        ...d,
        ...(d.imageUrl !== undefined ? { imageUrl: d.imageUrl || null } : {}),
        ...(d.unit ? { baseUnit: getBaseUnit(d.unit as UnitCode) } : {}),
      },
    });

    await publishStoreEvent({
      type: "product:updated",
      sellerId: seller.id,
      message: `Updated product ${updated.nameEn}`,
    });

    return NextResponse.json({ ok: true, product: updated });
  } catch {
    return NextResponse.json({ error: "Failed to update product." }, { status: 500 });
  }
}
