import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { fetchMandiSuggestions } from "@/services/mandi-feed";

export async function GET() {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const products = await prisma.product.findMany({
    where: { sellerId: seller.id, isActive: true },
    select: { id: true, sku: true },
  });

  const bySku = await fetchMandiSuggestions(products.map((p) => p.sku));
  const suggestionsByProductId: Record<string, (typeof bySku)[string]> = {};
  for (const p of products) {
    if (bySku[p.sku]) {
      suggestionsByProductId[p.id] = bySku[p.sku];
    }
  }

  return NextResponse.json({ suggestionsByProductId });
}
