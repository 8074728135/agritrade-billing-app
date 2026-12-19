import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { requireCustomerSession } from "@/lib/auth";
import { getIstDateOnly } from "@/lib/date-ist";

export const dynamic = "force-dynamic";

export async function GET() {
  const customer = await requireCustomerSession();
  if (!customer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = getIstDateOnly(0);

  const [products, stockAgg, invoices, payments] = await Promise.all([
    prisma.product.findMany({
      where: { sellerId: customer.sellerId, isActive: true },
      orderBy: [{ category: "asc" }, { nameEn: "asc" }],
      include: {
        dailyPrices: {
          where: { date: { lte: today } },
          orderBy: { date: "desc" },
          take: 1,
        },
      },
    }),
    prisma.stockMovement.groupBy({
      by: ["productId"],
      where: { sellerId: customer.sellerId },
      _sum: { changeBaseUnits: true },
    }),
    prisma.invoice.findMany({
      where: { sellerId: customer.sellerId, customerId: customer.id },
      include: { items: true },
      orderBy: { issuedAt: "desc" },
      take: 100,
    }),
    prisma.customerPayment.findMany({
      where: { sellerId: customer.sellerId, customerId: customer.id },
      orderBy: { paidAt: "desc" },
      take: 100,
    }),
  ]);

  const stockMap = new Map(stockAgg.map((s) => [s.productId, s._sum.changeBaseUnits ?? 0]));

  const catalogue = products.map((p) => {
    const latest = p.dailyPrices[0] ?? null;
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
      hsnCode: p.hsnCode,
      gstRateBps: p.gstRateBps,
      sellingPricePaise: latest?.sellingPricePaise ?? null,
      priceUpdatedAt: latest?.updatedAt ?? null,
      currentStockBaseUnits: stockMap.get(p.id) ?? 0,
      lowStockThresholdBase: p.lowStockThresholdBase,
    };
  });

  const totalInvoicedPaise = invoices
    .filter((i) => i.paymentStatus !== "CANCELLED")
    .reduce((sum, i) => sum + i.grandTotalPaise, 0);
  const totalPaidPaise = payments.reduce((sum, p) => sum + p.amountPaise, 0);
  const outstandingPaise = totalInvoicedPaise - totalPaidPaise;

  let upiQrDataUrl: string | null = null;
  if (outstandingPaise > 0 && customer.seller.upiId) {
    const rupees = Math.floor(outstandingPaise / 100);
    const paise = String(Math.abs(outstandingPaise % 100)).padStart(2, "0");
    const uri = `upi://pay?${new URLSearchParams({
      pa: customer.seller.upiId,
      pn: customer.seller.businessName,
      am: `${rupees}.${paise}`,
      cu: "INR",
      tn: `Ledger Balance - ${customer.name}`,
    }).toString()}`;
    upiQrDataUrl = await QRCode.toDataURL(uri, {
      width: 160,
      margin: 1,
      color: { dark: "#0F172A", light: "#FFFFFF" },
    });
  }

  return NextResponse.json({
    customer,
    catalogue,
    invoices,
    payments,
    summary: {
      totalInvoicedPaise,
      totalPaidPaise,
      outstandingPaise,
      upiQrDataUrl,
    },
  });
}
