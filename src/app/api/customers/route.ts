import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { STATE_NAME_BY_CODE, validateGstin } from "@/lib/states";

const CreateCustomerSchema = z.object({
  name: z.string().trim().min(2, "Customer name is required."),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile number."),
  gstin: z.string().trim().optional().default(""),
  stateCode: z.string().trim().refine((v) => STATE_NAME_BY_CODE.has(v), "Invalid state code."),
  address: z.string().trim().optional().default(""),
});

export async function GET() {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const customers = await prisma.customer.findMany({
    where: { sellerId: seller.id },
    orderBy: { name: "asc" },
    include: {
      invoices: {
        where: { paymentStatus: { not: "CANCELLED" } },
        select: { id: true, grandTotalPaise: true, paymentStatus: true },
      },
      payments: {
        select: { id: true, amountPaise: true, method: true, paidAt: true, reference: true },
        orderBy: { paidAt: "desc" },
      },
    },
  });

  const enriched = customers.map((c) => {
    const totalInvoicedPaise = c.invoices.reduce((sum, inv) => sum + inv.grandTotalPaise, 0);
    const totalPaidPaise = c.payments.reduce((sum, p) => sum + p.amountPaise, 0);
    const outstandingPaise = totalInvoicedPaise - totalPaidPaise;
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      gstin: c.gstin,
      stateCode: c.stateCode,
      address: c.address,
      invoiceCount: c.invoices.length,
      totalInvoicedPaise,
      totalPaidPaise,
      outstandingPaise,
      recentPayments: c.payments.slice(0, 5),
    };
  });

  return NextResponse.json({ customers: enriched });
}

export async function POST(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = CreateCustomerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid customer data." },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const gstinClean = d.gstin.toUpperCase();
    const check = validateGstin(gstinClean);
    if (!check.valid) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }

    const customer = await prisma.customer.create({
      data: {
        sellerId: seller.id,
        name: d.name,
        phone: d.phone,
        gstin: gstinClean || null,
        stateCode: d.stateCode,
        address: d.address,
      },
    });

    return NextResponse.json({ ok: true, customer }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to add customer." }, { status: 500 });
  }
}
