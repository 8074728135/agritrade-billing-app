import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireCustomerSession } from "@/lib/auth";
import { createInvoiceForSeller } from "@/lib/invoice-service";
import { createSignedPdfToken } from "@/lib/signed-url";
import { publishStoreEvent } from "@/lib/realtime";
import { UPI_ID_REGEX, UPI_REF_REGEX } from "@/lib/upi-and-media";

const PortalOrderSchema = z
  .object({
    notes: z.string().trim().max(250).optional(),
    paymentChoice: z.enum(["UPI_INITIATED", "CREDIT"]).default("UPI_INITIATED"),
    customerUpiId: z.string().trim().optional().default(""),
    upiApp: z.enum(["PhonePe", "Google Pay", "Paytm", "BHIM / UPI"]).optional().default("Google Pay"),
    upiReference: z.string().trim().max(64).optional().default(""),
    items: z
      .array(
        z.object({
          productId: z.string().min(1),
          quantityThousandths: z.number().int().positive(),
        }),
      )
      .min(1, "Add at least one item to place an order."),
  })
  .superRefine((val, ctx) => {
    if (val.paymentChoice === "UPI_INITIATED") {
      if (!UPI_ID_REGEX.test(val.customerUpiId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter your valid UPI ID (e.g. name@okaxis or 9876543210@ybl).",
        });
      }
      const ref = val.upiReference.trim();
      if (ref && !UPI_REF_REGEX.test(ref)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "UPI Transaction ID / UTR must be 8–40 alphanumeric characters.",
        });
      }
    }
  });

export async function POST(req: NextRequest) {
  const customer = await requireCustomerSession();
  if (!customer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = PortalOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid order." },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const isUpi = d.paymentChoice === "UPI_INITIATED";
    const trimmedRef = d.upiReference.trim();

    if (isUpi && trimmedRef) {
      const duplicate = await prisma.invoice.findFirst({
        where: {
          sellerId: customer.sellerId,
          upiReference: trimmedRef,
          upiClaimStatus: { not: "REJECTED" },
          paymentStatus: { not: "CANCELLED" },
        },
        select: { invoiceNumber: true },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: `Transaction ID ${trimmedRef} is already linked to invoice ${duplicate.invoiceNumber}.` },
          { status: 400 },
        );
      }
    }

    const result = await createInvoiceForSeller({
      sellerId: customer.sellerId,
      customerId: customer.id,
      placeOfSupplyState: customer.stateCode,
      paymentStatus: "UNPAID", // Stays UNPAID until owner confirms receipt of funds
      enforceStockAvailability: true,
      ...(isUpi
        ? {
            upiClaim: {
              customerUpiId: d.customerUpiId.toLowerCase(),
              upiApp: d.upiApp,
              upiReference: d.upiReference,
            },
          }
        : {}),
      notes: d.notes
        ? `Customer Order: ${d.notes}`
        : isUpi
          ? `Customer Portal UPI (${d.upiApp})`
          : "Customer Portal Credit Order",
      items: d.items,
    });

    await publishStoreEvent({
      type: "order:placed",
      sellerId: customer.sellerId,
      customerId: customer.id,
      invoiceNumber: result.invoice.invoiceNumber,
      message: isUpi
        ? `${customer.name} placed order ${result.invoice.invoiceNumber} & submitted UPI (${d.upiApp}: ${d.customerUpiId})`
        : `${customer.name} placed credit order ${result.invoice.invoiceNumber}`,
    });
    await publishStoreEvent({
      type: "stock:updated",
      sellerId: customer.sellerId,
    });

    const token = createSignedPdfToken(
      result.invoice.id,
      customer.sellerId,
      300,
      customer.id,
    );

    return NextResponse.json(
      {
        ok: true,
        invoice: result.invoice,
        pdfUrl: `/api/invoices/${result.invoice.id}/pdf?token=${encodeURIComponent(token)}`,
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("Portal order error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to place order." },
      { status: 400 },
    );
  }
}
