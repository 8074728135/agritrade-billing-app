import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSellerSession } from "@/lib/auth";
import { createInvoiceForSeller } from "@/lib/invoice-service";
import { createSignedPdfToken } from "@/lib/signed-url";
import { publishStoreEvent } from "@/lib/realtime";

const CreateInvoiceSchema = z.object({
  customerId: z.string().nullable().optional(),
  placeOfSupplyState: z.string().length(2).optional(),
  paymentStatus: z.enum(["PAID", "UNPAID"]).default("PAID"),
  paymentMethod: z.enum(["CASH", "UPI"]).optional().default("CASH"),
  notes: z.string().max(300).optional(),
  offlineClientId: z.string().max(80).nullable().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantityThousandths: z.number().int().positive(),
        offlineUnitPricePaise: z.number().int().min(0).optional(),
      }),
    )
    .min(1, "Add at least one item to generate an invoice."),
});

export async function GET(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  const status = (searchParams.get("status") ?? "").trim().toUpperCase();
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (from) {
    const d = new Date(`${from}T00:00:00.000Z`);
    if (!Number.isNaN(d.getTime())) dateFilter.gte = d;
  }
  if (to) {
    const d = new Date(`${to}T23:59:59.999Z`);
    if (!Number.isNaN(d.getTime())) dateFilter.lte = d;
  }

  const invoices = await prisma.invoice.findMany({
    where: {
      sellerId: seller.id,
      ...(status && ["PAID", "UNPAID", "PARTIAL", "CANCELLED"].includes(status)
        ? { paymentStatus: status as "PAID" | "UNPAID" | "PARTIAL" | "CANCELLED" }
        : {}),
      ...(dateFilter.gte || dateFilter.lte ? { issuedAt: dateFilter } : {}),
      ...(q
        ? {
            OR: [
              { invoiceNumber: { contains: q, mode: "insensitive" } },
              { customer: { name: { contains: q, mode: "insensitive" } } },
              { customer: { phone: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    include: {
      customer: {
        select: { id: true, name: true, phone: true, stateCode: true, gstin: true },
      },
      items: true,
    },
    orderBy: { issuedAt: "desc" },
    take: 200,
  });

  return NextResponse.json({ invoices });
}

export async function POST(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = CreateInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid invoice payload." },
        { status: 400 },
      );
    }

    const result = await createInvoiceForSeller({
      sellerId: seller.id,
      ...parsed.data,
    });

    if (!result.deduplicated) {
      await publishStoreEvent({
        type: "invoice:created",
        sellerId: seller.id,
        customerId: result.invoice.customerId,
        invoiceNumber: result.invoice.invoiceNumber,
      });
      await publishStoreEvent({
        type: "stock:updated",
        sellerId: seller.id,
      });
    }

    const token = createSignedPdfToken(result.invoice.id, seller.id, 300);
    const pdfUrl = `/api/invoices/${result.invoice.id}/pdf?token=${encodeURIComponent(token)}`;

    return NextResponse.json(
      {
        ok: true,
        invoice: result.invoice,
        deduplicated: result.deduplicated,
        pdfUrl,
      },
      { status: result.deduplicated ? 200 : 201 },
    );
  } catch (err) {
    console.error("Create invoice error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create invoice." },
      { status: 400 },
    );
  }
}
