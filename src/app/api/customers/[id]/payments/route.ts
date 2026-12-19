import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { publishStoreEvent } from "@/lib/realtime";

const RecordPaymentSchema = z.object({
  amountPaise: z.number().int().positive("Payment amount must be greater than zero."),
  method: z.enum(["CASH", "UPI", "CREDIT"]),
  invoiceId: z.string().optional(),
  reference: z.string().trim().max(120).optional().default(""),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: customerId } = await context.params;
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, sellerId: seller.id },
  });
  if (!customer) {
    return NextResponse.json({ error: "Customer not found." }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = RecordPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payment details." },
        { status: 400 },
      );
    }

    const d = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      if (d.invoiceId) {
        const inv = await tx.invoice.findFirst({
          where: { id: d.invoiceId, sellerId: seller.id, customerId: customer.id },
        });
        if (!inv) {
          throw new Error("Invoice not found for this customer.");
        }
      }

      const created = await tx.customerPayment.create({
        data: {
          sellerId: seller.id,
          customerId: customer.id,
          invoiceId: d.invoiceId || null,
          amountPaise: d.amountPaise,
          method: d.method,
          reference: d.reference || null,
        },
      });

      // Recompute customer's outstanding balance
      const [invoices, payments] = await Promise.all([
        tx.invoice.findMany({
          where: { sellerId: seller.id, customerId: customer.id, paymentStatus: { not: "CANCELLED" } },
          orderBy: { issuedAt: "asc" },
          select: { id: true, grandTotalPaise: true, paymentStatus: true },
        }),
        tx.customerPayment.findMany({
          where: { sellerId: seller.id, customerId: customer.id },
          select: { amountPaise: true, invoiceId: true },
        }),
      ]);

      const totalInvoicedPaise = invoices.reduce((s, i) => s + i.grandTotalPaise, 0);
      const totalPaidPaise = payments.reduce((s, p) => s + p.amountPaise, 0);
      const outstandingPaise = totalInvoicedPaise - totalPaidPaise;

      // Reconcile invoice payment statuses (PAID / PARTIAL / UNPAID) using FIFO pool for unlinked payments
      const directPaidMap = new Map<string, number>();
      let generalPoolPaise = 0;
      for (const p of payments) {
        if (p.invoiceId) {
          directPaidMap.set(p.invoiceId, (directPaidMap.get(p.invoiceId) ?? 0) + p.amountPaise);
        } else {
          generalPoolPaise += p.amountPaise;
        }
      }

      for (const inv of invoices) {
        const directPaid = directPaidMap.get(inv.id) ?? 0;
        const remainingNeeded = Math.max(0, inv.grandTotalPaise - directPaid);
        const appliedFromPool = Math.min(remainingNeeded, generalPoolPaise);
        generalPoolPaise -= appliedFromPool;
        const effectivePaid = directPaid + appliedFromPool;

        const nextStatus =
          effectivePaid >= inv.grandTotalPaise
            ? "PAID"
            : effectivePaid > 0
              ? "PARTIAL"
              : "UNPAID";

        if (nextStatus !== inv.paymentStatus) {
          await tx.invoice.update({
            where: { id: inv.id },
            data: { paymentStatus: nextStatus },
          });
        }
      }

      return { created, outstandingPaise };
    }, { maxWait: 15000, timeout: 25000 });

    await publishStoreEvent({
      type: "payment:recorded",
      sellerId: seller.id,
      customerId: customer.id,
      message: `Payment recorded for ${customer.name}`,
    });

    return NextResponse.json(
      { ok: true, payment: result.created, outstandingPaise: result.outstandingPaise },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to record payment." },
      { status: 400 },
    );
  }
}
