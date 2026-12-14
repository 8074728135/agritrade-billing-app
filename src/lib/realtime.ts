import { EventEmitter } from "node:events";
import crypto from "node:crypto";
import { prisma } from "./prisma";

export type RealtimeEventType =
  | "price:updated"
  | "product:updated"
  | "stock:updated"
  | "invoice:created"
  | "invoice:cancelled"
  | "payment:recorded"
  | "order:placed";

export interface StoreRealtimeEvent {
  id: string;
  type: RealtimeEventType;
  sellerId: string;
  customerId?: string | null;
  invoiceNumber?: string;
  message?: string;
  timestamp: string;
}

const globalForRealtime = globalThis as unknown as {
  agritradeRealtimeBus: EventEmitter | undefined;
};

const bus = globalForRealtime.agritradeRealtimeBus ?? new EventEmitter();
bus.setMaxListeners(200);
if (process.env.NODE_ENV !== "production") {
  globalForRealtime.agritradeRealtimeBus = bus;
}

/**
 * Publish a store event to both the in-memory SSE bus (instant push on persistent Node)
 * and PostgreSQL StoreEvent table (for serverless environments such as Vercel).
 */
export async function publishStoreEvent(
  event: Omit<StoreRealtimeEvent, "id" | "timestamp">,
): Promise<void> {
  const id = crypto.randomUUID();
  const now = new Date();
  const payload: StoreRealtimeEvent = {
    id,
    ...event,
    timestamp: now.toISOString(),
  };

  bus.emit(`seller:${event.sellerId}`, payload);

  try {
    await prisma.storeEvent.create({
      data: {
        id,
        sellerId: event.sellerId,
        customerId: event.customerId ?? null,
        type: event.type,
        invoiceNumber: event.invoiceNumber ?? null,
        message: event.message ?? null,
        createdAt: now,
      },
    });
  } catch {
    // Non-fatal: DB event persistence should never break core billing/order mutations
  }
}

export function subscribeSellerEvents(
  sellerId: string,
  listener: (event: StoreRealtimeEvent) => void,
): () => void {
  const channel = `seller:${sellerId}`;
  bus.on(channel, listener);
  return () => {
    bus.off(channel, listener);
  };
}
