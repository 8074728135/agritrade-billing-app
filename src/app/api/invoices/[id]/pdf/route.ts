import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireCustomerSession, requireSellerSession } from "@/lib/auth";
import { verifySignedPdfToken } from "@/lib/signed-url";
import { generateInvoicePdfBuffer } from "@/lib/pdf-invoice";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const token = new URL(req.url).searchParams.get("token");
  if (!token) {
    return NextResponse.json({ error: "Missing signed download token." }, { status: 403 });
  }

  const check = verifySignedPdfToken(token);
  if (!check.valid) {
    return NextResponse.json(
      { error: check.reason === "expired" ? "Download link expired." : "Invalid signed link." },
      { status: 403 },
    );
  }

  if (check.payload.invoiceId !== id) {
    return NextResponse.json({ error: "Forbidden: token mismatch." }, { status: 403 });
  }

  const isCustomerToken = Boolean(check.payload.customerId);
  const seller = isCustomerToken ? null : await requireSellerSession();
  const customer = isCustomerToken ? await requireCustomerSession() : null;

  if (isCustomerToken) {
    if (!customer) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (
      check.payload.sellerId !== customer.sellerId ||
      check.payload.customerId !== customer.id
    ) {
      return NextResponse.json({ error: "Forbidden: you do not own this invoice." }, { status: 403 });
    }
  } else {
    if (!seller) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (check.payload.sellerId !== seller.id) {
      return NextResponse.json({ error: "Forbidden: you do not own this invoice." }, { status: 403 });
    }
  }

  const invoice = await prisma.invoice.findFirst({
    where: {
      id,
      sellerId: isCustomerToken ? customer!.sellerId : seller!.id,
      ...(isCustomerToken ? { customerId: customer!.id } : {}),
    },
    include: {
      seller: true,
      customer: true,
      items: true,
    },
  });

  if (!invoice) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }

  const buffer = await generateInvoicePdfBuffer({
    invoiceNumber: invoice.invoiceNumber,
    documentType: invoice.documentType,
    issuedAt: invoice.issuedAt,
    placeOfSupplyState: invoice.placeOfSupplyState,
    paymentStatus: invoice.paymentStatus,
    seller: {
      businessName: invoice.seller.businessName,
      ownerName: invoice.seller.ownerName,
      address: invoice.seller.address,
      phone: invoice.seller.phone,
      gstin: invoice.seller.gstin,
      stateCode: invoice.seller.stateCode,
      upiId: invoice.seller.upiId,
      bankDetails: invoice.seller.bankDetails,
      taxMode: invoice.seller.taxMode,
      preferredLanguage: invoice.seller.preferredLanguage,
    },
    customer: invoice.customer
      ? {
          name: invoice.customer.name,
          phone: invoice.customer.phone,
          gstin: invoice.customer.gstin,
          stateCode: invoice.customer.stateCode,
          address: invoice.customer.address,
        }
      : null,
    items: invoice.items,
    subtotalPaise: invoice.subtotalPaise,
    cgstPaise: invoice.cgstPaise,
    sgstPaise: invoice.sgstPaise,
    igstPaise: invoice.igstPaise,
    roundOffPaise: invoice.roundOffPaise,
    grandTotalPaise: invoice.grandTotalPaise,
  });

  const safeFilename = `${invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${safeFilename}"`,
      "Cache-Control": "no-store, private",
    },
  });
}
