import type { Prisma } from "@prisma/client";

/**
 * Indian Financial Year runs April 1 to March 31.
 * For Dec 2026 -> "26-27". For Feb 2027 -> "26-27". For Apr 2027 -> "27-28".
 */
export function getIndianFinancialYear(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth(); // 0 = Jan, 3 = Apr
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
}

/**
 * Format invoice number: PREFIX/FY/00001 — strictly <= 16 characters.
 * Example: AT/26-27/00042 (14 chars).
 */
export function formatInvoiceNumber(prefix: string, financialYear: string, serial: number): string {
  const cleanPrefix = prefix
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 4) || "AT";
  const padded = String(serial).padStart(5, "0");
  const candidate = `${cleanPrefix}/${financialYear}/${padded}`;
  if (candidate.length > 16) {
    // Trim prefix to ensure strict <= 16 char compliance
    const maxPrefixLen = Math.max(1, 16 - 1 - financialYear.length - 1 - padded.length);
    return `${cleanPrefix.slice(0, maxPrefixLen)}/${financialYear}/${padded}`;
  }
  return candidate;
}

/**
 * Issue a gap-free sequential invoice number inside an active Prisma transaction
 * using an atomic PostgreSQL UPSERT + RETURNING.
 */
export async function issueNextInvoiceNumber(
  tx: Prisma.TransactionClient,
  sellerId: string,
  prefix: string,
  issuedAt: Date = new Date(),
): Promise<{ invoiceNumber: string; financialYear: string; serial: number }> {
  const financialYear = getIndianFinancialYear(issuedAt);

  const counter = await tx.invoiceCounter.upsert({
    where: {
      sellerId_financialYear: {
        sellerId,
        financialYear,
      },
    },
    create: {
      sellerId,
      financialYear,
      lastNumber: 1,
    },
    update: {
      lastNumber: { increment: 1 },
    },
    select: {
      lastNumber: true,
    },
  });

  const serial = counter.lastNumber;
  const invoiceNumber = formatInvoiceNumber(prefix, financialYear, serial);
  return { invoiceNumber, financialYear, serial };
}
