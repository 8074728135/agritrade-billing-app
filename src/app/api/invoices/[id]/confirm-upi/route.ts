import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { publishStoreEvent } from "@/lib/realtime";

const ConfirmUpiSchema = z.object({
  action: z.enum(["CONFIRM", "REJECT"]),
  upiReference: z.string().trim().max(64).optional().default(""),
  reason: z.string().trim().max(200).optional().default(""),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;

  try {
    const body = await req.json();
    const parsed = ConfirmUpiSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payment confirmation payload." },
        { status: 400 },
      );
    }

    const d = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { id, sellerId: seller.id },
        include: { payments: true, customer: true },
      });
      if (!invoice) {
        throw new Error("Invoice not found.");
      }
      if (invoice.paymentStatus === "CANCELLED") {
        throw new Error("Cancelled invoices cannot confirm UPI payment.");
      }

      if (d.action === "CONFIRM") {
        if (invoice.paymentStatus === "PAID") {
          const alreadyPaidInv = await tx.invoice.update({
            where: { id: invoice.id },
            data: { upiClaimStatus: "CONFIRMED" },
          });
          return { invoice: alreadyPaidInv, customerId: invoice.customerId };
        }

        const alreadyPaidPaise = invoice.payments.reduce((sum, p) => sum + p.amountPaise, 0);
        const remainingPaise = Math.max(0, invoice.grandTotalPaise - alreadyPaidPaise);
        const finalRef =
          d.upiReference ||
          invoice.upiReference ||
          `UPI Confirmed (${invoice.invoiceNumber})`;

        if (invoice.customerId && remainingPaise > 0) {
          await tx.customerPayment.create({
            data: {
              sellerId: seller.id,
              customerId: invoice.customerId,
              invoiceId: invoice.id,
              amountPaise: remainingPaise,
              method: "UPI",
              reference: finalRef,
            },
          });
        }

        const paidInv = await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            paymentStatus: "PAID",
            upiClaimStatus: "CONFIRMED",
            upiReference: d.upiReference || invoice.upiReference,
          },
        });
        return { invoice: paidInv, customerId: invoice.customerId };
      }

      const rejectedInv = await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          upiClaimStatus: "REJECTED",
          ...(d.reason
            ? {
                notes: invoice.notes
                  ? `${invoice.notes} • UPI Rejected: ${d.reason}`
                  : `UPI Rejected: ${d.reason}`,
              }
            : {}),
        },
      });
      return { invoice: rejectedInv, customerId: invoice.customerId };
    }, { maxWait: 15000, timeout: 25000 });

    await publishStoreEvent({
      type: "payment:recorded",
      sellerId: seller.id,
      customerId: updated.customerId,
      invoiceNumber: updated.invoice.invoiceNumber,
      message:
        d.action === "CONFIRM"
          ? `Owner confirmed UPI payment for ${updated.invoice.invoiceNumber}`
          : `Owner rejected UPI payment claim for ${updated.invoice.invoiceNumber}`,
    });

    return NextResponse.json({ ok: true, invoice: updated.invoice });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update UPI confirmation." },
      { status: 400 },
    );
  }
}
