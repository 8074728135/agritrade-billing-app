import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireCustomerSession } from "@/lib/auth";
import { publishStoreEvent } from "@/lib/realtime";
import { UPI_ID_REGEX, UPI_REF_REGEX } from "@/lib/upi-and-media";

const ClaimUpiSchema = z.object({
  customerUpiId: z
    .string()
    .trim()
    .regex(UPI_ID_REGEX, "Enter your valid UPI ID (e.g. name@okaxis)."),
  upiApp: z.enum(["PhonePe", "Google Pay", "Paytm", "BHIM / UPI"]).default("Google Pay"),
  upiReference: z
    .string()
    .trim()
    .max(64)
    .optional()
    .default("")
    .refine(
      (v) => !v || UPI_REF_REGEX.test(v),
      "UPI Transaction ID / UTR must be 8–40 alphanumeric characters.",
    ),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const customer = await requireCustomerSession();
  if (!customer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;

  try {
    const body = await req.json();
    const parsed = ClaimUpiSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid UPI details." },
        { status: 400 },
      );
    }

    const invoice = await prisma.invoice.findFirst({
      where: {
        id,
        sellerId: customer.sellerId,
        customerId: customer.id,
      },
    });

    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }
    if (invoice.paymentStatus === "PAID" || invoice.paymentStatus === "CANCELLED") {
      return NextResponse.json(
        { error: "This invoice cannot accept a UPI payment claim." },
        { status: 400 },
      );
    }

    const trimmedRef = parsed.data.upiReference.trim();
    if (trimmedRef) {
      const duplicate = await prisma.invoice.findFirst({
        where: {
          sellerId: customer.sellerId,
          id: { not: invoice.id },
          upiReference: trimmedRef,
          upiClaimStatus: { not: "REJECTED" },
          paymentStatus: { not: "CANCELLED" },
        },
        select: { invoiceNumber: true },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: `Transaction ID ${trimmedRef} is already used on ${duplicate.invoiceNumber}.` },
          { status: 400 },
        );
      }
    }

    const updated = await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        upiClaimStatus: "PENDING_OWNER_CONFIRMATION",
        customerUpiId: parsed.data.customerUpiId.toLowerCase(),
        upiApp: parsed.data.upiApp,
        upiReference: parsed.data.upiReference || null,
        paymentClaimedAt: new Date(),
      },
    });

    await publishStoreEvent({
      type: "order:placed",
      sellerId: customer.sellerId,
      customerId: customer.id,
      invoiceNumber: updated.invoiceNumber,
      message: `${customer.name} submitted UPI payment (${parsed.data.upiApp}: ${parsed.data.customerUpiId}) for ${updated.invoiceNumber}`,
    });

    return NextResponse.json({ ok: true, invoice: updated });
  } catch {
    return NextResponse.json({ error: "Failed to submit UPI payment claim." }, { status: 500 });
  }
}
