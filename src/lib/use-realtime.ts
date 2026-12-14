"use client";

import { useEffect } from "react";
import type { StoreRealtimeEvent } from "./realtime";

export function useStoreRealtimeListener(onEvent: (event: StoreRealtimeEvent) => void) {
  useEffect(() => {
    const handler = (e: Event) => {
      const custom = e as CustomEvent<StoreRealtimeEvent>;
      if (custom.detail) {
        onEvent(custom.detail);
      }
    };
    window.addEventListener("agritrade-realtime", handler);
    return () => {
      window.removeEventListener("agritrade-realtime", handler);
    };
  }, [onEvent]);
}

/**
 * Hybrid real-time client:
 * - Connects EventSource (/api/realtime) for instant push on persistent Node servers.
 * - Also polls /api/realtime/poll every 4s when tab is visible & online so Vercel serverless
 *   deployments still deliver near-instant cross-user updates without dropped lambda events.
 * - Deduplicates events by event.id.
 */
export function connectHybridStoreRealtime(
  portal: "owner" | "customer",
  onEvent: (event: StoreRealtimeEvent) => void,
  onConnectionChange?: (connected: boolean) => void,
): () => void {
  let active = true;
  const seenIds = new Set<string>();
  let lastSince = new Date(Date.now() - 5000).toISOString();

  const dispatchOnce = (ev: StoreRealtimeEvent) => {
    if (!active || !ev?.id) return;
    if (seenIds.has(ev.id)) return;
    seenIds.add(ev.id);
    if (seenIds.size > 300) {
      const first = seenIds.values().next().value;
      if (first) seenIds.delete(first);
    }
    if (ev.timestamp && ev.timestamp > lastSince) {
      lastSince = ev.timestamp;
    }
    onEvent(ev);
  };

  let es: EventSource | null = null;
  try {
    es = new EventSource(`/api/realtime?portal=${portal}`);
    es.addEventListener("connected", () => {
      if (active) onConnectionChange?.(true);
    });
    es.addEventListener("update", (msg) => {
      try {
        const parsed = JSON.parse((msg as MessageEvent).data) as StoreRealtimeEvent;
        dispatchOnce(parsed);
      } catch {
        // Ignore malformed SSE payload
      }
    });
    es.onerror = () => {
      // Keep polling active even if serverless SSE reconnects
    };
  } catch {
    // Fallback strictly to poll
  }

  const poll = async () => {
    if (!active || document.hidden || (typeof navigator !== "undefined" && !navigator.onLine)) {
      return;
    }
    try {
      const res = await fetch(
        `/api/realtime/poll?portal=${portal}&since=${encodeURIComponent(lastSince)}`,
        { cache: "no-store" },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        serverTime?: string;
        events?: StoreRealtimeEvent[];
      };
      if (!active) return;
      onConnectionChange?.(true);
      if (Array.isArray(data.events)) {
        for (const ev of data.events) {
          dispatchOnce(ev);
        }
      }
      if (data.serverTime && data.serverTime > lastSince) {
        lastSince = data.serverTime;
      }
    } catch {
      if (active) onConnectionChange?.(false);
    }
  };

  const intervalId = window.setInterval(() => {
    void poll();
  }, 4000);

  return () => {
    active = false;
    window.clearInterval(intervalId);
    es?.close();
  };
}
