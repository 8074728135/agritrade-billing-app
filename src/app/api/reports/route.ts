import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { GST_RATE_OPTIONS } from "@/lib/gst-config";

function getPeriodBounds(now: Date, monthParam?: string | null) {
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayOfWeek = (now.getUTCDay() + 6) % 7; // Monday = 0
  const weekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - dayOfWeek));

  let monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  let monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
    const [y, m] = monthParam.split("-").map((x) => Number.parseInt(x, 10));
    monthStart = new Date(Date.UTC(y, m - 1, 1));
    monthEnd = new Date(Date.UTC(y, m, 1));
  }

  return { todayStart, weekStart, monthStart, monthEnd };
}

export async function GET(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const monthParam = new URL(req.url).searchParams.get("month");
  const now = new Date();
  const { todayStart, weekStart, monthStart, monthEnd } = getPeriodBounds(now, monthParam);

  const [todayAgg, weekAgg, monthInvoices] = await Promise.all([
    prisma.invoice.aggregate({
      where: {
        sellerId: seller.id,
        paymentStatus: { not: "CANCELLED" },
        issuedAt: { gte: todayStart },
      },
      _sum: { grandTotalPaise: true, cgstPaise: true, sgstPaise: true, igstPaise: true },
      _count: { id: true },
    }),
    prisma.invoice.aggregate({
      where: {
        sellerId: seller.id,
        paymentStatus: { not: "CANCELLED" },
        issuedAt: { gte: weekStart },
      },
      _sum: { grandTotalPaise: true, cgstPaise: true, sgstPaise: true, igstPaise: true },
      _count: { id: true },
    }),
    prisma.invoice.findMany({
      where: {
        sellerId: seller.id,
        paymentStatus: { not: "CANCELLED" },
        issuedAt: { gte: monthStart, lt: monthEnd },
      },
      include: { items: true },
    }),
  ]);

  let monthSalesPaise = 0;
  let monthTaxPaise = 0;

  const productTotals = new Map<string, { name: string; salesPaise: number; lineCount: number }>();
  const rateBuckets = new Map<
    number,
    { rateBps: number; taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number; totalTaxPaise: number }
  >();

  for (const r of GST_RATE_OPTIONS) {
    rateBuckets.set(r.bps, {
      rateBps: r.bps,
      taxablePaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 0,
    });
  }

  for (const inv of monthInvoices) {
    monthSalesPaise += inv.grandTotalPaise;
    monthTaxPaise += inv.cgstPaise + inv.sgstPaise + inv.igstPaise;

    for (const item of inv.items) {
      const prevProd = productTotals.get(item.productId) ?? {
        name: item.nameSnapshot,
        salesPaise: 0,
        lineCount: 0,
      };
      prevProd.salesPaise += item.lineTotalPaise;
      prevProd.lineCount += 1;
      productTotals.set(item.productId, prevProd);

      const bucket = rateBuckets.get(item.gstRateBpsSnapshot) ?? {
        rateBps: item.gstRateBpsSnapshot,
        taxablePaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 0,
      };
      bucket.taxablePaise += item.taxableValuePaise;
      bucket.cgstPaise += item.cgstPaise;
      bucket.sgstPaise += item.sgstPaise;
      bucket.igstPaise += item.igstPaise;
      bucket.totalTaxPaise += item.cgstPaise + item.sgstPaise + item.igstPaise;
      rateBuckets.set(item.gstRateBpsSnapshot, bucket);
    }
  }

  const topProducts = [...productTotals.entries()]
    .map(([productId, v]) => ({ productId, ...v }))
    .sort((a, b) => b.salesPaise - a.salesPaise)
    .slice(0, 5);

  const gstSummary = [...rateBuckets.values()].sort((a, b) => a.rateBps - b.rateBps);

  return NextResponse.json({
    month: monthParam || `${monthStart.getUTCFullYear()}-${String(monthStart.getUTCMonth() + 1).padStart(2, "0")}`,
    periods: {
      today: {
        salesTotalPaise: todayAgg._sum.grandTotalPaise ?? 0,
        invoiceCount: todayAgg._count.id,
        taxCollectedPaise:
          (todayAgg._sum.cgstPaise ?? 0) +
          (todayAgg._sum.sgstPaise ?? 0) +
          (todayAgg._sum.igstPaise ?? 0),
      },
      thisWeek: {
        salesTotalPaise: weekAgg._sum.grandTotalPaise ?? 0,
        invoiceCount: weekAgg._count.id,
        taxCollectedPaise:
          (weekAgg._sum.cgstPaise ?? 0) +
          (weekAgg._sum.sgstPaise ?? 0) +
          (weekAgg._sum.igstPaise ?? 0),
      },
      thisMonth: {
        salesTotalPaise: monthSalesPaise,
        invoiceCount: monthInvoices.length,
        taxCollectedPaise: monthTaxPaise,
      },
    },
    topProducts,
    gstSummary,
  });
}
