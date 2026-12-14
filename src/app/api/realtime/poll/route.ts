import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCustomerSessionFromCookies, getSessionFromCookies } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const portal = searchParams.get("portal");
  const sinceRaw = searchParams.get("since");

  const sellerSession = portal === "customer" ? null : await getSessionFromCookies();
  const customerSession = portal === "owner" ? null : await getCustomerSessionFromCookies();

  const activeRole =
    portal === "customer"
      ? customerSession
        ? "CUSTOMER"
        : null
      : portal === "owner"
        ? sellerSession
          ? "SELLER"
          : null
        : sellerSession
          ? "SELLER"
          : customerSession
            ? "CUSTOMER"
            : null;

  if (!activeRole) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sellerId =
    activeRole === "SELLER" ? sellerSession!.sellerId : customerSession!.sellerId;
  const customerId = activeRole === "CUSTOMER" ? customerSession!.customerId : null;

  const parsedSince = sinceRaw ? new Date(sinceRaw) : new Date(Date.now() - 10_000);
  const sinceDate = Number.isNaN(parsedSince.getTime())
    ? new Date(Date.now() - 10_000)
    : parsedSince;

  const rows = await prisma.storeEvent.findMany({
    where: {
      sellerId,
      createdAt: { gt: sinceDate },
      ...(customerId
        ? {
            OR: [
              { type: { in: ["price:updated", "product:updated", "stock:updated"] } },
              { customerId },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "asc" },
    take: 50,
  });

  const serverTime = new Date().toISOString();
  const events = rows.map((r) => ({
    id: r.id,
    type: r.type,
    sellerId: r.sellerId,
    customerId: r.customerId,
    invoiceNumber: r.invoiceNumber ?? undefined,
    message: r.message ?? undefined,
    timestamp: r.createdAt.toISOString(),
  }));

  return NextResponse.json(
    { ok: true, serverTime, events },
    { headers: { "Cache-Control": "no-store" } },
  );
}
