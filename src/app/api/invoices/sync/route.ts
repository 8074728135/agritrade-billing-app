import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSellerSession } from "@/lib/auth";
import { createInvoiceForSeller } from "@/lib/invoice-service";
import { publishStoreEvent } from "@/lib/realtime";

const SyncInvoicesSchema = z.object({
  invoices: z
    .array(
      z.object({
        offlineClientId: z.string().min(4).max(80),
        customerId: z.string().nullable().optional(),
        placeOfSupplyState: z.string().length(2).optional(),
        paymentStatus: z.enum(["PAID", "UNPAID"]).default("PAID"),
        paymentMethod: z.enum(["CASH", "UPI"]).optional().default("CASH"),
        issuedAt: z.string().datetime().optional(),
        items: z
          .array(
            z.object({
              productId: z.string().min(1),
              quantityThousandths: z.number().int().positive(),
              offlineUnitPricePaise: z.number().int().min(0),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});

export async function POST(req: NextRequest) {
  const seller = await requireSellerSession();
  if (!seller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = SyncInvoicesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid sync payload." },
        { status: 400 },
      );
    }

    const synced: Array<{ offlineClientId: string; invoiceId: string; invoiceNumber: string }> = [];

    for (const entry of parsed.data.invoices) {
      const res = await createInvoiceForSeller({
        sellerId: seller.id,
        customerId: entry.customerId,
        placeOfSupplyState: entry.placeOfSupplyState,
        paymentStatus: entry.paymentStatus,
        paymentMethod: entry.paymentMethod,
        offlineClientId: entry.offlineClientId,
        issuedAt: entry.issuedAt ? new Date(entry.issuedAt) : new Date(),
        items: entry.items,
      });
      synced.push({
        offlineClientId: entry.offlineClientId,
        invoiceId: res.invoice.id,
        invoiceNumber: res.invoice.invoiceNumber,
      });
    }

    if (synced.length > 0) {
      await publishStoreEvent({
        type: "invoice:created",
        sellerId: seller.id,
        message: `Synced ${synced.length} offline invoice(s)`,
      });
      await publishStoreEvent({
        type: "stock:updated",
        sellerId: seller.id,
      });
    }

    return NextResponse.json({ ok: true, syncedCount: synced.length, synced });
  } catch (err) {
    console.error("Sync invoices error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to sync offline invoices." },
      { status: 400 },
    );
  }
}
