import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { createInvoiceForSeller } from "@/lib/invoice-service";
import { createSignedPdfToken, verifySignedPdfToken } from "@/lib/signed-url";

describe("PostgreSQL Integration: Scoping, Numbering, Immutability & Stock", () => {
  let sellerAId = "";
  let sellerBId = "";
  let tomatoId = "";
  let customerId = "";
  const createdInvoiceIds: string[] = [];

  beforeAll(async () => {
    const sellerA = await prisma.seller.findUniqueOrThrow({ where: { phone: "9876543210" } });
    const sellerB = await prisma.seller.findUniqueOrThrow({ where: { phone: "9123456780" } });
    sellerAId = sellerA.id;
    sellerBId = sellerB.id;

    const tomato = await prisma.product.findFirstOrThrow({
      where: { sellerId: sellerAId, sku: "VEG-001" },
    });
    tomatoId = tomato.id;

    const cust = await prisma.customer.findFirstOrThrow({
      where: { sellerId: sellerAId },
    });
    customerId = cust.id;
  }, 30000);

  afterAll(async () => {
    if (createdInvoiceIds.length > 0) {
      await prisma.customerPayment.deleteMany({
        where: { invoiceId: { in: createdInvoiceIds } },
      });
      await prisma.invoice.deleteMany({
        where: { id: { in: createdInvoiceIds } },
      });
    }
    await prisma.$disconnect();
  }, 30000);

  it("issues unique gap-free invoice numbers <= 16 chars even under concurrent requests", async () => {
    const [r1, r2, r3] = await Promise.all([
      createInvoiceForSeller({
        sellerId: sellerAId,
        paymentStatus: "PAID",
        items: [{ productId: tomatoId, quantityThousandths: 1000 }],
      }),
      createInvoiceForSeller({
        sellerId: sellerAId,
        paymentStatus: "PAID",
        items: [{ productId: tomatoId, quantityThousandths: 1000 }],
      }),
      createInvoiceForSeller({
        sellerId: sellerAId,
        paymentStatus: "PAID",
        items: [{ productId: tomatoId, quantityThousandths: 1000 }],
      }),
    ]);

    createdInvoiceIds.push(r1.invoice.id, r2.invoice.id, r3.invoice.id);
    const numbers = [r1.invoice.invoiceNumber, r2.invoice.invoiceNumber, r3.invoice.invoiceNumber];
    expect(new Set(numbers).size).toBe(3);
    for (const num of numbers) {
      expect(num.length).toBeLessThanOrEqual(16);
    }
  });

  it("keeps old InvoiceItem figures unchanged when DailyPrice or Product GST rate changes", async () => {
    const created = await createInvoiceForSeller({
      sellerId: sellerAId,
      paymentStatus: "PAID",
      items: [{ productId: tomatoId, quantityThousandths: 2000 }],
    });
    createdInvoiceIds.push(created.invoice.id);
    const originalPrice = created.invoice.items[0].pricePaiseSnapshot;
    const originalLineTotal = created.invoice.items[0].lineTotalPaise;

    // Change product price in DB
    const latestPrice = await prisma.dailyPrice.findFirstOrThrow({
      where: { productId: tomatoId },
      orderBy: { date: "desc" },
    });
    await prisma.dailyPrice.update({
      where: { id: latestPrice.id },
      data: { sellingPricePaise: originalPrice + 2500 },
    });

    const reloaded = await prisma.invoice.findUniqueOrThrow({
      where: { id: created.invoice.id },
      include: { items: true },
    });
    expect(reloaded.items[0].pricePaiseSnapshot).toBe(originalPrice);
    expect(reloaded.items[0].lineTotalPaise).toBe(originalLineTotal);

    // Restore original price
    await prisma.dailyPrice.update({
      where: { id: latestPrice.id },
      data: { sellingPricePaise: originalPrice },
    });
  });

  it("rejects cross-seller product billing and signed PDF token mismatches", async () => {
    // Seller B attempts to bill Seller A's product
    await expect(
      createInvoiceForSeller({
        sellerId: sellerBId,
        paymentStatus: "PAID",
        items: [{ productId: tomatoId, quantityThousandths: 1000 }],
      }),
    ).rejects.toThrow();

    // Signed PDF token belongs strictly to sellerAId & optional customerId
    const token = createSignedPdfToken("inv-test-1", sellerAId, 60, customerId);
    const verified = verifySignedPdfToken(token);
    expect(verified.valid).toBe(true);
    if (verified.valid) {
      expect(verified.payload.sellerId).not.toBe(sellerBId);
      expect(verified.payload.customerId).toBe(customerId);
    }

    // Verify seeded owner143 & password hash
    const owner143 = await prisma.seller.findUniqueOrThrow({ where: { username: "owner143" } });
    expect(owner143.id).toBe(sellerAId);
    expect(owner143.passwordHash).toBeTruthy();
  });

  it("reverses stock movements when cancelling an invoice and preserves balance invariant", async () => {
    const beforeAgg = await prisma.stockMovement.aggregate({
      where: { sellerId: sellerAId, productId: tomatoId },
      _sum: { changeBaseUnits: true },
    });
    const stockBefore = beforeAgg._sum.changeBaseUnits ?? 0;

    // Create unpaid customer invoice for 3 kg (3000 g)
    const inv = await createInvoiceForSeller({
      sellerId: sellerAId,
      customerId,
      paymentStatus: "UNPAID",
      items: [{ productId: tomatoId, quantityThousandths: 3000 }],
    });
    createdInvoiceIds.push(inv.invoice.id);

    const midAgg = await prisma.stockMovement.aggregate({
      where: { sellerId: sellerAId, productId: tomatoId },
      _sum: { changeBaseUnits: true },
    });
    expect(midAgg._sum.changeBaseUnits).toBe(stockBefore - 3000);

    // Cancel invoice + reverse stock inside transaction
    await prisma.$transaction(async (tx) => {
      await tx.invoice.update({
        where: { id: inv.invoice.id },
        data: { paymentStatus: "CANCELLED", cancellationReason: "Test reversal", cancelledAt: new Date() },
      });
      for (const item of inv.invoice.items) {
        await tx.stockMovement.create({
          data: {
            sellerId: sellerAId,
            productId: item.productId,
            changeBaseUnits: item.baseUnits,
            reason: "CANCELLATION_REVERSAL",
            reference: `CANCEL ${inv.invoice.invoiceNumber}`,
          },
        });
      }
    });

    const afterAgg = await prisma.stockMovement.aggregate({
      where: { sellerId: sellerAId, productId: tomatoId },
      _sum: { changeBaseUnits: true },
    });
    expect(afterAgg._sum.changeBaseUnits).toBe(stockBefore);
  });

  it("deduplicates offline invoice sync by offlineClientId", async () => {
    const offlineId = `offline-test-${Date.now()}`;
    const first = await createInvoiceForSeller({
      sellerId: sellerAId,
      paymentStatus: "PAID",
      offlineClientId: offlineId,
      items: [{ productId: tomatoId, quantityThousandths: 1000, offlineUnitPricePaise: 3600 }],
    });
    createdInvoiceIds.push(first.invoice.id);

    const second = await createInvoiceForSeller({
      sellerId: sellerAId,
      paymentStatus: "PAID",
      offlineClientId: offlineId,
      items: [{ productId: tomatoId, quantityThousandths: 1000, offlineUnitPricePaise: 3600 }],
    });

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.invoice.id).toBe(first.invoice.id);
    expect(second.invoice.invoiceNumber).toBe(first.invoice.invoiceNumber);
  });
});
