import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { createSignedPdfToken } from "@/lib/signed-url";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const invoice = await prisma.invoice.findFirst({
    where: { id, sellerId: seller.id },
    select: { id: true },
  });
  if (!invoice) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }

  const token = createSignedPdfToken(invoice.id, seller.id, 300);
  return NextResponse.json({
    ok: true,
    url: `/api/invoices/${invoice.id}/pdf?token=${encodeURIComponent(token)}`,
    expiresInSeconds: 300,
  });
}
