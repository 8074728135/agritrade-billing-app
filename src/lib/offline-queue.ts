import type { GstCalculationResult } from "./gst-engine";

export interface QueuedOfflineInvoice {
  offlineClientId: string;
  provisionalNumber: string;
  createdAtIso: string;
  customerId: string | null;
  customerName: string;
  placeOfSupplyState: string;
  paymentStatus: "PAID" | "UNPAID";
  paymentMethod: "CASH" | "UPI";
  items: Array<{
    productId: string;
    name: string;
    quantityThousandths: number;
    offlineUnitPricePaise: number;
  }>;
  totals: GstCalculationResult;
}

const QUEUE_KEY = "agritrade_offline_invoice_queue_v1";
const DEVICE_KEY = "agritrade_device_id_v1";
const SEQ_KEY = "agritrade_offline_seq_v1";

export function createOfflineClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `off-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getOrCreateDeviceShortId(): string {
  if (typeof window === "undefined") return "DEV";
  let id = window.localStorage.getItem(DEVICE_KEY);
  if (!id) {
    const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "A1B2";
    id = rand;
    window.localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export function nextProvisionalOfflineNumber(): string {
  if (typeof window === "undefined") return "OFFLINE-DEV-001";
  const dev = getOrCreateDeviceShortId();
  const prev = Number.parseInt(window.localStorage.getItem(SEQ_KEY) ?? "0", 10) || 0;
  const next = prev + 1;
  window.localStorage.setItem(SEQ_KEY, String(next));
  return `OFFLINE-${dev}-${String(next).padStart(3, "0")}`;
}

export function loadOfflineInvoiceQueue(): QueuedOfflineInvoice[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineInvoice(inv: QueuedOfflineInvoice): QueuedOfflineInvoice[] {
  const queue = loadOfflineInvoiceQueue();
  queue.push(inv);
  window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  return queue;
}

export function removeSyncedOfflineInvoices(syncedClientIds: string[]): QueuedOfflineInvoice[] {
  const set = new Set(syncedClientIds);
  const remaining = loadOfflineInvoiceQueue().filter((q) => !set.has(q.offlineClientId));
  window.localStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  return remaining;
}

export async function syncOfflineInvoicesNow(): Promise<{
  syncedCount: number;
  synced: Array<{ offlineClientId: string; invoiceId: string; invoiceNumber: string }>;
  remainingCount: number;
}> {
  const queue = loadOfflineInvoiceQueue();
  if (queue.length === 0) {
    return { syncedCount: 0, synced: [], remainingCount: 0 };
  }

  const res = await fetch("/api/invoices/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      invoices: queue.map((q) => ({
        offlineClientId: q.offlineClientId,
        customerId: q.customerId,
        placeOfSupplyState: q.placeOfSupplyState,
        paymentStatus: q.paymentStatus,
        paymentMethod: q.paymentMethod,
        issuedAt: q.createdAtIso,
        items: q.items.map((i) => ({
          productId: i.productId,
          quantityThousandths: i.quantityThousandths,
          offlineUnitPricePaise: i.offlineUnitPricePaise,
        })),
      })),
    }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Sync failed");
  }

  const data = (await res.json()) as {
    syncedCount: number;
    synced: Array<{ offlineClientId: string; invoiceId: string; invoiceNumber: string }>;
  };

  const remaining = removeSyncedOfflineInvoices(data.synced.map((s) => s.offlineClientId));
  return {
    syncedCount: data.syncedCount,
    synced: data.synced,
    remainingCount: remaining.length,
  };
}
