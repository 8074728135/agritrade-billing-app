import { NextRequest, NextResponse } from "next/server";
import { getCustomerSessionFromCookies, getSessionFromCookies } from "@/lib/auth";
import { subscribeSellerEvents } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const portal = new URL(req.url).searchParams.get("portal");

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
  const encoder = new TextEncoder();

  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`));

      unsubscribe = subscribeSellerEvents(sellerId, (event) => {
        if (customerId) {
          const isStoreCatalogEvent =
            event.type === "price:updated" ||
            event.type === "product:updated" ||
            event.type === "stock:updated";
          const isOwnEvent = event.customerId === customerId;
          if (!isStoreCatalogEvent && !isOwnEvent) {
            return;
          }
        }
        try {
          controller.enqueue(
            encoder.encode(`event: update\ndata: ${JSON.stringify(event)}\n\n`),
          );
        } catch {
          // Stream closed
        }
      });

      heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          // Stream closed
        }
      }, 20000);
    },
    cancel() {
      if (heartbeat) clearInterval(heartbeat);
      if (unsubscribe) unsubscribe();
    },
  });

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
