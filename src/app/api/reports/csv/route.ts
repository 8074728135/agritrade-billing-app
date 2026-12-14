import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { formatPaise } from "@/lib/money";

function csvEscape(cell: string): string {
  if (cell.includes(",") || cell.includes('"') || cell.includes("\n")) {
    return `"${cell.replaceAll('"', '""')}"`;
  }
  return cell;
}

export async function GET(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const monthParam = new URL(req.url).searchParams.get("month");
  const now = new Date();
  let monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  let monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  let monthLabel = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;

  if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
    const [y, m] = monthParam.split("-").map((x) => Number.parseInt(x, 10));
    monthStart = new Date(Date.UTC(y, m - 1, 1));
    monthEnd = new Date(Date.UTC(y, m, 1));
    monthLabel = monthParam;
  }

  const invoices = await prisma.invoice.findMany({
    where: {
      sellerId: seller.id,
      paymentStatus: { not: "CANCELLED" },
      issuedAt: { gte: monthStart, lt: monthEnd },
    },
    include: { items: true, customer: true },
    orderBy: { issuedAt: "asc" },
  });

  const rows: string[][] = [
    ["AgriTrade Ledger & Compare - Monthly GST Summary", monthLabel, seller.businessName, seller.gstin ?? "Unregistered"],
    [],
    ["GST Rate (%)", "Taxable Value (INR)", "CGST (INR)", "SGST (INR)", "IGST (INR)", "Total Tax (INR)"],
  ];

  const byRate = new Map<number, { taxable: number; cgst: number; sgst: number; igst: number }>();
  for (const inv of invoices) {
    for (const item of inv.items) {
      const b = byRate.get(item.gstRateBpsSnapshot) ?? { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
      b.taxable += item.taxableValuePaise;
      b.cgst += item.cgstPaise;
      b.sgst += item.sgstPaise;
      b.igst += item.igstPaise;
      byRate.set(item.gstRateBpsSnapshot, b);
    }
  }

  for (const [bps, b] of [...byRate.entries()].sort((a, c) => a[0] - c[0])) {
    rows.push([
      `${(bps / 100).toFixed(0)}%`,
      formatPaise(b.taxable),
      formatPaise(b.cgst),
      formatPaise(b.sgst),
      formatPaise(b.igst),
      formatPaise(b.cgst + b.sgst + b.igst),
    ]);
  }

  rows.push([]);
  rows.push([
    "Invoice #",
    "Date",
    "Document Type",
    "Customer",
    "Items",
    "Taxable (INR)",
    "CGST (INR)",
    "SGST (INR)",
    "IGST (INR)",
    "Grand Total (INR)",
  ]);

  for (const inv of invoices) {
    rows.push([
      inv.invoiceNumber,
      inv.issuedAt.toISOString().slice(0, 10),
      inv.documentType,
      inv.customer?.name ?? "Walk-in Customer",
      inv.items.map((i) => i.nameSnapshot).join(" | "),
      formatPaise(inv.subtotalPaise),
      formatPaise(inv.cgstPaise),
      formatPaise(inv.sgstPaise),
      formatPaise(inv.igstPaise),
      formatPaise(inv.grandTotalPaise),
    ]);
  }

  // UTF-8 BOM (\uFEFF) ensures Excel opens ₹ and Tamil/Telugu/Hindi characters intact
  const csvContent = "\uFEFF" + rows.map((r) => r.map(csvEscape).join(",")).join("\r\n");

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="agritrade-gst-${monthLabel}.csv"`,
      "Cache-Control": "no-store, private",
    },
  });
}
