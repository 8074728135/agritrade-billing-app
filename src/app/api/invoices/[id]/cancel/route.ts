import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { publishStoreEvent } from "@/lib/realtime";

const CancelSchema = z.object({
  reason: z.string().trim().min(3, "Please provide a cancellation reason (at least 3 characters).").max(250),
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
    const parsed = CancelSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Cancellation reason is required." },
        { status: 400 },
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { id, sellerId: seller.id },
        include: { items: true },
      });

      if (!invoice) {
        throw new Error("NOT_FOUND");
      }
      if (invoice.paymentStatus === "CANCELLED") {
        throw new Error("ALREADY_CANCELLED");
      }

      const cancelled = await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          paymentStatus: "CANCELLED",
          cancellationReason: parsed.data.reason,
          cancelledAt: new Date(),
        },
      });

      // Reverse every SALE stock movement cleanly in one batch
      if (invoice.items.length > 0) {
        await tx.stockMovement.createMany({
          data: invoice.items.map((item) => ({
            sellerId: seller.id,
            productId: item.productId,
            changeBaseUnits: item.baseUnits,
            reason: "CANCELLATION_REVERSAL" as const,
            reference: `CANCEL ${invoice.invoiceNumber}: ${parsed.data.reason}`,
          })),
        });
      }

      // Remove any auto-recorded payments tied directly to this cancelled invoice
      await tx.customerPayment.deleteMany({
        where: { sellerId: seller.id, invoiceId: invoice.id },
      });

      return cancelled;
    }, { maxWait: 15000, timeout: 25000 });

    await publishStoreEvent({
      type: "invoice:cancelled",
      sellerId: seller.id,
      customerId: updated.customerId,
      invoiceNumber: updated.invoiceNumber,
    });
    await publishStoreEvent({
      type: "stock:updated",
      sellerId: seller.id,
    });

    return NextResponse.json({ ok: true, invoice: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "NOT_FOUND") {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }
    if (msg === "ALREADY_CANCELLED") {
      return NextResponse.json({ error: "Invoice is already cancelled." }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to cancel invoice." }, { status: 500 });
  }
}
