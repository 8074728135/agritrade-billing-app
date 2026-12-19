import type { Language, PaymentMethod, PaymentStatus, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { calculateInvoiceTotals, type GstLineInput } from "./gst-engine";
import { issueNextInvoiceNumber } from "./invoice-number";
import { quantityThousandthsToBaseUnits, type UnitCode } from "./units";
import { getLocalizedProductName } from "@/i18n";

export interface CreateInvoiceLineInput {
  productId: string;
  quantityThousandths: number;
  /** Used when syncing an invoice created offline so it honours the price captured at sale time. */
  offlineUnitPricePaise?: number;
}

export interface CreateInvoiceInput {
  sellerId: string;
  customerId?: string | null;
  placeOfSupplyState?: string;
  paymentStatus: "PAID" | "UNPAID";
  paymentMethod?: "CASH" | "UPI";
  upiClaim?: {
    customerUpiId: string;
    upiApp: string;
    upiReference?: string;
  };
  enforceStockAvailability?: boolean;
  notes?: string;
  offlineClientId?: string | null;
  issuedAt?: Date;
  items: CreateInvoiceLineInput[];
}

export async function createInvoiceForSeller(input: CreateInvoiceInput) {
  if (input.items.length === 0) {
    throw new Error("Cannot generate an invoice with an empty cart.");
  }

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // Idempotency for offline sync
    if (input.offlineClientId) {
      const existing = await tx.invoice.findUnique({
        where: {
          sellerId_offlineClientId: {
            sellerId: input.sellerId,
            offlineClientId: input.offlineClientId,
          },
        },
        include: { items: true, customer: true },
      });
      if (existing) {
        return { invoice: existing, deduplicated: true };
      }
    }

    const seller = await tx.seller.findUniqueOrThrow({
      where: { id: input.sellerId },
    });

    let customer: { id: string; stateCode: string } | null = null;
    if (input.customerId) {
      const found = await tx.customer.findFirst({
        where: { id: input.customerId, sellerId: input.sellerId },
        select: { id: true, stateCode: true },
      });
      if (!found) {
        throw new Error("Customer not found for this seller.");
      }
      customer = found;
    }

    const placeOfSupplyState =
      input.placeOfSupplyState || customer?.stateCode || seller.stateCode;

    const productIds = [...new Set(input.items.map((i) => i.productId))];
    const [products, stockGrouped] = await Promise.all([
      tx.product.findMany({
        where: { sellerId: input.sellerId, id: { in: productIds } },
        include: {
          dailyPrices: {
            orderBy: { date: "desc" },
            take: 1,
          },
        },
      }),
      input.enforceStockAvailability
        ? tx.stockMovement.groupBy({
            by: ["productId"],
            where: { sellerId: input.sellerId, productId: { in: productIds } },
            _sum: { changeBaseUnits: true },
          })
        : Promise.resolve([]),
    ]);
    const productMap = new Map(products.map((p) => [p.id, p]));
    const stockMap = new Map(
      stockGrouped.map((s) => [s.productId, s._sum.changeBaseUnits ?? 0]),
    );

    const engineLines: GstLineInput[] = [];
    const baseUnitsByIdx: number[] = [];
    const unitByIdx: UnitCode[] = [];

    for (const line of input.items) {
      const product = productMap.get(line.productId);
      if (!product) {
        throw new Error("One or more selected products do not belong to this seller.");
      }
      if (!Number.isSafeInteger(line.quantityThousandths) || line.quantityThousandths <= 0) {
        throw new Error(`Invalid quantity for ${product.nameEn}.`);
      }

      const localizedName = getLocalizedProductName(
        product,
        seller.preferredLanguage as Language,
      );

      const latestDbPrice = product.dailyPrices[0]?.sellingPricePaise ?? 0;
      if (input.enforceStockAvailability) {
        if (product.dailyPrices.length === 0 || latestDbPrice <= 0) {
          throw new Error(`Price is not currently available for ${localizedName}.`);
        }
        const neededBase = quantityThousandthsToBaseUnits(
          line.quantityThousandths,
          product.unit as UnitCode,
        );
        const availableBase = stockMap.get(product.id) ?? 0;
        if (availableBase < neededBase) {
          throw new Error(`Insufficient stock for ${localizedName}. Please adjust quantity.`);
        }
        stockMap.set(product.id, availableBase - neededBase);
      }

      const unitPricePaise =
        typeof line.offlineUnitPricePaise === "number" &&
        Number.isSafeInteger(line.offlineUnitPricePaise) &&
        line.offlineUnitPricePaise >= 0
          ? line.offlineUnitPricePaise
          : latestDbPrice;

      engineLines.push({
        productId: product.id,
        name: localizedName,
        hsnCode: product.hsnCode,
        unit: product.unit,
        quantityThousandths: line.quantityThousandths,
        unitPricePaise,
        gstRateBps: product.gstRateBps,
      });

      unitByIdx.push(product.unit as UnitCode);
      baseUnitsByIdx.push(
        quantityThousandthsToBaseUnits(line.quantityThousandths, product.unit as UnitCode),
      );
    }

    const calc = calculateInvoiceTotals({
      sellerStateCode: seller.stateCode,
      placeOfSupplyStateCode: placeOfSupplyState,
      sellerTaxMode: seller.taxMode,
      roundOffEnabled: seller.roundOffEnabled,
      items: engineLines,
    });

    const issuedAt = input.issuedAt ?? new Date();
    const { invoiceNumber, financialYear } = await issueNextInvoiceNumber(
      tx,
      seller.id,
      seller.invoicePrefix,
      issuedAt,
    );

    const invoice = await tx.invoice.create({
      data: {
        sellerId: seller.id,
        customerId: customer?.id ?? null,
        invoiceNumber,
        financialYear,
        documentType: calc.documentType,
        placeOfSupplyState,
        subtotalPaise: calc.subtotalPaise,
        cgstPaise: calc.cgstPaise,
        sgstPaise: calc.sgstPaise,
        igstPaise: calc.igstPaise,
        roundOffPaise: calc.roundOffPaise,
        grandTotalPaise: calc.grandTotalPaise,
        paymentStatus: input.paymentStatus as PaymentStatus,
        ...(input.upiClaim
          ? {
              upiClaimStatus: "PENDING_OWNER_CONFIRMATION" as const,
              customerUpiId: input.upiClaim.customerUpiId,
              upiApp: input.upiClaim.upiApp,
              upiReference: input.upiClaim.upiReference || null,
              paymentClaimedAt: issuedAt,
            }
          : {}),
        offlineClientId: input.offlineClientId || null,
        notes: input.notes || null,
        issuedAt,
        items: {
          create: calc.lines.map((line, idx) => ({
            productId: line.productId,
            nameSnapshot: line.name,
            unitSnapshot: unitByIdx[idx],
            pricePaiseSnapshot: line.unitPricePaise,
            hsnSnapshot: line.hsnCode,
            gstRateBpsSnapshot: line.gstRateBps,
            quantityThousandths: line.quantityThousandths,
            baseUnits: baseUnitsByIdx[idx],
            taxableValuePaise: line.taxableValuePaise,
            cgstPaise: line.cgstPaise,
            sgstPaise: line.sgstPaise,
            igstPaise: line.igstPaise,
            lineTotalPaise: line.lineTotalPaise,
          })),
        },
      },
      include: {
        items: true,
        customer: true,
      },
    });

    // Automatic SALE stock movements in single batch
    await tx.stockMovement.createMany({
      data: calc.lines.map((line, i) => ({
        sellerId: seller.id,
        productId: line.productId,
        changeBaseUnits: -baseUnitsByIdx[i],
        reason: "SALE" as const,
        reference: invoice.invoiceNumber,
      })),
    });

    // Record automatic payment for PAID customer invoices so ledger balance = invoices - payments
    if (customer && input.paymentStatus === "PAID" && calc.grandTotalPaise > 0) {
      await tx.customerPayment.create({
        data: {
          sellerId: seller.id,
          customerId: customer.id,
          invoiceId: invoice.id,
          amountPaise: calc.grandTotalPaise,
          method: (input.paymentMethod ?? "CASH") as PaymentMethod,
          reference: `Paid on ${invoice.invoiceNumber}`,
          paidAt: issuedAt,
        },
      });
    }

    return { invoice, deduplicated: false };
  }, { maxWait: 15000, timeout: 25000 });
}
