"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  ShoppingBasket,
  ShoppingCart,
  FileText,
  Wallet,
  LogOut,
  Search,
  Minus,
  Plus,
  Trash2,
  X,
  Copy,
  Check,
  Radio,
  ExternalLink,
  Store,
  CheckCircle2,
  Phone,
  MapPin,
  Smartphone,
  Share2,
  Download,
} from "lucide-react";
import { ProductThumbnail } from "@/components/ProductThumbnail";
import {
  getDictionary,
  getLocalizedProductName,
  interpolate,
  LANGUAGE_OPTIONS,
  type AppLanguage,
} from "@/i18n";
import { calculateInvoiceTotals } from "@/lib/gst-engine";
import { formatPaise } from "@/lib/money";
import { getStateName } from "@/lib/states";
import {
  allowsDecimalQuantity,
  formatBaseStock,
  formatQuantity,
  parseQuantityInputToThousandths,
  quantityThousandthsToBaseUnits,
  unitLabel,
  type UnitCode,
} from "@/lib/units";
import { connectHybridStoreRealtime } from "@/lib/use-realtime";

export interface CustomerPortalIdentity {
  id: string;
  sellerId: string;
  name: string;
  phone: string;
  email: string | null;
  gstin: string | null;
  stateCode: string;
  address: string;
  preferredLanguage: AppLanguage;
  seller: {
    id: string;
    businessName: string;
    phone: string;
    address: string;
    stateCode: string;
    upiId: string;
    taxMode: "REGULAR" | "COMPOSITION" | "UNREGISTERED";
    roundOffEnabled: boolean;
  };
}

interface CatalogProduct {
  id: string;
  sku: string;
  nameEn: string;
  nameTa: string;
  nameTe: string;
  nameHi: string;
  category: string;
  imageUrl?: string | null;
  unit: UnitCode;
  hsnCode: string;
  gstRateBps: number;
  sellingPricePaise: number | null;
  currentStockBaseUnits: number;
  lowStockThresholdBase: number;
}

interface PortalInvoiceItem {
  id: string;
  nameSnapshot: string;
  unitSnapshot: UnitCode;
  quantityThousandths: number;
  lineTotalPaise: number;
}

interface PortalInvoice {
  id: string;
  invoiceNumber: string;
  documentType: string;
  grandTotalPaise: number;
  paymentStatus: string;
  upiClaimStatus: "NONE" | "PENDING_OWNER_CONFIRMATION" | "CONFIRMED" | "REJECTED";
  customerUpiId: string | null;
  upiApp: string | null;
  upiReference: string | null;
  cancellationReason: string | null;
  issuedAt: string;
  notes: string | null;
  items: PortalInvoiceItem[];
}

interface PortalPayment {
  id: string;
  amountPaise: number;
  method: string;
  reference: string | null;
  paidAt: string;
}

interface UpiQrPayload {
  payeeUpiId: string;
  payeeName: string;
  payeePhone?: string;
  amountPaise: number;
  upiUri: string;
  phonePeUri: string;
  gpayUri: string;
  paytmUri: string;
  qrDataUrl: string;
}

const UPI_APPS = [
  { id: "Google Pay", label: "Google Pay", key: "gpayUri" },
  { id: "PhonePe", label: "PhonePe", key: "phonePeUri" },
  { id: "Paytm", label: "Paytm", key: "paytmUri" },
  { id: "BHIM / UPI", label: "BHIM / UPI", key: "upiUri" },
] as const;

export function CustomerPortalClient({ customer }: { customer: CustomerPortalIdentity }) {
  const router = useRouter();
  const [lang, setLang] = useState<AppLanguage>(customer.preferredLanguage);
  const [tab, setTab] = useState<"overview" | "shop">("shop");
  const [liveConnected, setLiveConnected] = useState(false);

  const [catalogue, setCatalogue] = useState<CatalogProduct[]>([]);
  const [invoices, setInvoices] = useState<PortalInvoice[]>([]);
  const [payments, setPayments] = useState<PortalPayment[]>([]);
  const [summary, setSummary] = useState<{
    totalInvoicedPaise: number;
    totalPaidPaise: number;
    outstandingPaise: number;
    upiQrDataUrl: string | null;
  }>({
    totalInvoicedPaise: 0,
    totalPaidPaise: 0,
    outstandingPaise: 0,
    upiQrDataUrl: null,
  });

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [cart, setCart] = useState<Array<{ productId: string; quantityThousandths: number }>>([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [orderNotes, setOrderNotes] = useState("");
  const [stockNotice, setStockNotice] = useState<string | null>(null);

  // Payment modal state (works for new Cart checkout OR paying an existing UNPAID invoice)
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payTargetInvoice, setPayTargetInvoice] = useState<PortalInvoice | null>(null);
  const [upiQrInfo, setUpiQrInfo] = useState<UpiQrPayload | null>(null);
  const [selectedUpiApp, setSelectedUpiApp] = useState<(typeof UPI_APPS)[number]["id"]>("Google Pay");
  const [customerUpiId, setCustomerUpiId] = useState("");
  const [utrRef, setUtrRef] = useState("");
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [upiAppLaunched, setUpiAppLaunched] = useState(false);
  const [returnedFromUpiApp, setReturnedFromUpiApp] = useState(false);

  const [sharedProductId, setSharedProductId] = useState<string | null>(null);
  const [shareMenuProductId, setShareMenuProductId] = useState<string | null>(null);
  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);

  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orderNotice, setOrderNotice] = useState<{ invoiceNumber: string; pdfUrl: string } | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const t = getDictionary(lang);
  const cartStorageKey = `agritrade_customer_cart_v1_${customer.id}`;
  const pendingUpiStorageKey = `agritrade_pending_upi_v1_${customer.id}`;
  const storeUpiId = customer.seller.upiId || "msgowrish@sbi";

  const refreshOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/portal/overview", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setCatalogue(data.catalogue ?? []);
      setInvoices(data.invoices ?? []);
      setPayments(data.payments ?? []);
      if (data.summary) setSummary(data.summary);
    } finally {
      setLoading(false);
    }
  }, []);

  // Check URL ?product=<id> highlight and pending UPI return state on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      const params = new URLSearchParams(window.location.search);
      const shared = params.get("product");
      if (shared) {
        setSharedProductId(shared);
        setTab("shop");
      }

      try {
        const pendingRaw = window.localStorage.getItem(pendingUpiStorageKey);
        if (pendingRaw) {
          const pending = JSON.parse(pendingRaw) as {
            upiApp?: (typeof UPI_APPS)[number]["id"];
            launchedAt?: number;
          };
          if (pending.launchedAt && Date.now() - pending.launchedAt < 30 * 60 * 1000) {
            if (pending.upiApp) setSelectedUpiApp(pending.upiApp);
            setUpiAppLaunched(true);
            setReturnedFromUpiApp(true);
            setPayModalOpen(true);
          } else {
            window.localStorage.removeItem(pendingUpiStorageKey);
          }
        }
      } catch {
        // Ignore malformed storage
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [pendingUpiStorageKey]);

  // Auto-detect when customer returns to the website tab from PhonePe/GPay/Paytm
  useEffect(() => {
    if (!upiAppLaunched) return;
    const markReturned = () => {
      if (document.visibilityState === "visible") {
        setReturnedFromUpiApp(true);
      }
    };
    window.addEventListener("focus", markReturned);
    document.addEventListener("visibilitychange", markReturned);
    return () => {
      window.removeEventListener("focus", markReturned);
      document.removeEventListener("visibilitychange", markReturned);
    };
  }, [upiAppLaunched]);
  // Load persisted cart from localStorage cleanly on mount
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      try {
        const raw = window.localStorage.getItem(cartStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setCart(
              parsed.filter(
                (x) =>
                  x &&
                  typeof x.productId === "string" &&
                  typeof x.quantityThousandths === "number" &&
                  x.quantityThousandths > 0,
              ),
            );
          }
        }
      } catch {
        // Ignore malformed localStorage
      } finally {
        setCartLoaded(true);
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [cartStorageKey]);

  // Persist cart to localStorage whenever modified
  useEffect(() => {
    if (!cartLoaded) return;
    try {
      window.localStorage.setItem(cartStorageKey, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart, cartLoaded, cartStorageKey]);

  // Initial overview fetch + hybrid real-time subscription
  useEffect(() => {
    let active = true;
    fetch("/api/portal/overview", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setCatalogue(data.catalogue ?? []);
        setInvoices(data.invoices ?? []);
        setPayments(data.payments ?? []);
        if (data.summary) setSummary(data.summary);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const disconnectRealtime = connectHybridStoreRealtime(
      "customer",
      () => {
        if (active) void refreshOverview();
      },
      (connected) => {
        if (active) setLiveConnected(connected);
      },
    );

    return () => {
      active = false;
      disconnectRealtime();
    };
  }, [refreshOverview]);

  const productMap = useMemo(() => new Map(catalogue.map((p) => [p.id, p])), [catalogue]);
  const categories = useMemo(
    () => ["ALL", ...new Set(catalogue.map((p) => p.category))],
    [catalogue],
  );
  const cartMap = useMemo(
    () => new Map(cart.map((c) => [c.productId, c.quantityThousandths])),
    [cart],
  );

  const filteredCatalogue = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = catalogue.filter((p) => {
      if (categoryFilter !== "ALL" && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.nameEn.toLowerCase().includes(q) ||
        p.nameTa.toLowerCase().includes(q) ||
        p.nameTe.toLowerCase().includes(q) ||
        p.nameHi.toLowerCase().includes(q)
      );
    });
    if (!sharedProductId) return list;
    return [...list].sort((a, b) =>
      a.id === sharedProductId ? -1 : b.id === sharedProductId ? 1 : 0,
    );
  }, [catalogue, search, categoryFilter, sharedProductId]);

  function setQty(productId: string, nextThousandths: number) {
    setStockNotice(null);
    const prod = productMap.get(productId);
    if (prod && nextThousandths > 0) {
      const requestedBase = quantityThousandthsToBaseUnits(nextThousandths, prod.unit);
      if (requestedBase > prod.currentStockBaseUnits) {
        setStockNotice(
          interpolate(t.portal.maxStockReached, {
            available: formatBaseStock(prod.currentStockBaseUnits, prod.unit),
          }),
        );
        return;
      }
    }

    setCart((prev) => {
      if (nextThousandths <= 0) return prev.filter((c) => c.productId !== productId);
      if (prev.some((c) => c.productId === productId)) {
        return prev.map((c) =>
          c.productId === productId ? { ...c, quantityThousandths: nextThousandths } : c,
        );
      }
      return [...prev, { productId, quantityThousandths: nextThousandths }];
    });
  }

  function stepQty(p: CatalogProduct, delta: 1 | -1) {
    const cur = cartMap.get(p.id) ?? 0;
    const step = allowsDecimalQuantity(p.unit) ? 500 : 1000;
    const next = Math.max(0, cur + delta * step);
    setQty(p.id, next);
  }

  const totals = useMemo(() => {
    const items = cart
      .map((entry) => {
        const p = productMap.get(entry.productId);
        if (!p) return null;
        return {
          productId: p.id,
          name: getLocalizedProductName(p, lang),
          hsnCode: p.hsnCode,
          unit: p.unit,
          quantityThousandths: entry.quantityThousandths,
          unitPricePaise: p.sellingPricePaise ?? 0,
          gstRateBps: p.gstRateBps,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return calculateInvoiceTotals({
      sellerStateCode: customer.seller.stateCode,
      placeOfSupplyStateCode: customer.stateCode,
      sellerTaxMode: customer.seller.taxMode,
      roundOffEnabled: customer.seller.roundOffEnabled,
      items,
    });
  }, [cart, productMap, lang, customer]);

  async function openPaymentModal(existingInvoice: PortalInvoice | null) {
    setError(null);
    setPayTargetInvoice(existingInvoice);
    setUpiAppLaunched(false);
    setReturnedFromUpiApp(false);
    setPayModalOpen(true);
    setCartDrawerOpen(false);
    const amountPaise = existingInvoice
      ? existingInvoice.grandTotalPaise
      : totals.grandTotalPaise;
    const note = existingInvoice
      ? existingInvoice.invoiceNumber
      : `Order - ${customer.name}`;

    try {
      const res = await fetch(
        `/api/portal/upi-qr?amountPaise=${amountPaise}&note=${encodeURIComponent(note)}`,
        { cache: "no-store" },
      );
      if (res.ok) {
        const data = (await res.json()) as UpiQrPayload;
        setUpiQrInfo(data);
      }
    } catch {
      // Keep modal open even if QR preview fails
    }
  }

  async function handleSubmitOrder(paymentChoice: "UPI_INITIATED" | "CREDIT") {
    if (placing) return;
    setError(null);

    if (payTargetInvoice) {
      // Paying an existing UNPAID invoice via UPI
      setPlacing(true);
      try {
        const res = await fetch(`/api/portal/invoices/${payTargetInvoice.id}/claim-upi`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customerUpiId,
            upiApp: selectedUpiApp,
            upiReference: utrRef,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || t.common.error);
          return;
        }
        setPayModalOpen(false);
        setPayTargetInvoice(null);
        setUpiAppLaunched(false);
        setReturnedFromUpiApp(false);
        try {
          window.localStorage.removeItem(pendingUpiStorageKey);
        } catch {
          // Ignore storage error
        }
        setUtrRef("");
        await refreshOverview();
      } catch {
        setError(t.common.error);
      } finally {
        setPlacing(false);
      }
      return;
    }

    if (cart.length === 0) return;
    setPlacing(true);
    try {
      const res = await fetch("/api/portal/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notes: orderNotes,
          paymentChoice,
          customerUpiId: paymentChoice === "UPI_INITIATED" ? customerUpiId : "",
          upiApp: selectedUpiApp,
          upiReference: utrRef,
          items: cart,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.error);
        return;
      }
      setCart([]);
      setOrderNotes("");
      setUtrRef("");
      setPayModalOpen(false);
      setUpiAppLaunched(false);
      setReturnedFromUpiApp(false);
      try {
        window.localStorage.removeItem(pendingUpiStorageKey);
      } catch {
        // Ignore storage error
      }
      setOrderNotice({
        invoiceNumber: data.invoice.invoiceNumber,
        pdfUrl: data.pdfUrl,
      });
      setTab("overview");
      await refreshOverview();
    } catch {
      setError(t.common.error);
    } finally {
      setPlacing(false);
    }
  }

  async function openInvoicePdf(invoiceId: string) {
    const res = await fetch(`/api/portal/invoices/${invoiceId}/sign`, { method: "POST" });
    const data = await res.json();
    if (res.ok) {
      setPdfPreviewUrl(data.url);
    }
  }

  async function handleLangChange(nextLang: AppLanguage) {
    setLang(nextLang);
    await fetch("/api/portal/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferredLanguage: nextLang }),
    }).catch(() => undefined);
  }

  async function handleLogout() {
    await fetch("/api/customer/auth/logout", { method: "POST" });
    router.push("/login?portal=customer");
    router.refresh();
  }

  async function handleCopyUpi() {
    const idToCopy = upiQrInfo?.payeeUpiId || storeUpiId;
    try {
      await navigator.clipboard.writeText(idToCopy);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  }

  function getSelectedAppHref(): string {
    if (!upiQrInfo) return "#";
    const found = UPI_APPS.find((a) => a.id === selectedUpiApp);
    if (!found) return upiQrInfo.upiUri;
    return upiQrInfo[found.key];
  }

  function handleLaunchUpiApp() {
    setUpiAppLaunched(true);
    setReturnedFromUpiApp(false);
    try {
      window.localStorage.setItem(
        pendingUpiStorageKey,
        JSON.stringify({
          upiApp: selectedUpiApp,
          launchedAt: Date.now(),
          targetInvoiceId: payTargetInvoice?.id ?? null,
        }),
      );
    } catch {
      // Ignore storage error
    }
  }

  function buildProductSharePayload(p: CatalogProduct) {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const shareUrl = `${origin}/portal?product=${encodeURIComponent(p.id)}`;
    const priceText =
      p.sellingPricePaise !== null
        ? `${formatPaise(p.sellingPricePaise)}/${unitLabel(p.unit)}`
        : "Fresh stock available";
    const name = getLocalizedProductName(p, lang);
    const text = `${name} (${priceText}) at ${customer.seller.businessName}\nOrder here: ${shareUrl}`;
    return { shareUrl, name, text };
  }

  async function handleShareProduct(p: CatalogProduct) {
    const { shareUrl, name, text } = buildProductSharePayload(p);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: name, text, url: shareUrl });
        return;
      } catch {
        // User cancelled or browser blocked native share; show fallback share menu
      }
    }
    setShareMenuProductId((prev) => (prev === p.id ? null : p.id));
  }

  async function handleCopyProductShareLink(p: CatalogProduct) {
    const { shareUrl } = buildProductSharePayload(p);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShareId(p.id);
      window.setTimeout(() => {
        setCopiedShareId((cur) => (cur === p.id ? null : cur));
      }, 2000);
    } catch {
      // Ignore clipboard failure
    }
  }

  const cartItemsPanel = (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[18px] font-semibold text-[#0F172A]">
          {t.portal.basketTitle} ({cart.length})
        </h2>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={() => setCart([])}
            className="min-h-[44px] px-2.5 rounded-[4px] text-[#B91C1C] hover:bg-[#FEF2F2] text-[12px] font-semibold inline-flex items-center gap-1"
          >
            <Trash2 className="w-4 h-4" />
            {t.portal.clearCart}
          </button>
        )}
      </div>

      {totals.lines.length === 0 ? (
        <div className="py-8 px-4 text-center text-[13px] text-[#475569] border border-dashed border-[#CBD5E1] rounded-[4px]">
          {t.portal.emptyBasket}
        </div>
      ) : (
        <div className="divide-y divide-[#E2E8F0] max-h-[320px] overflow-y-auto">
          {totals.lines.map((line) => {
            const prod = productMap.get(line.productId);
            const unit = line.unit as UnitCode;
            return (
              <div key={line.productId} className="py-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {prod && (
                      <ProductThumbnail
                        name={line.name}
                        category={prod.category}
                        imageUrl={prod.imageUrl}
                        size="sm"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="font-medium text-[14px] text-[#0F172A] truncate">
                        {line.name}
                      </div>
                      <div className="text-[11px] font-mono-num text-[#475569]">
                        {formatPaise(line.unitPricePaise)}/{unitLabel(unit)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono-num text-[14px] font-semibold text-[#0F172A]">
                      {formatPaise(line.lineTotalPaise)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQty(line.productId, 0)}
                      aria-label={`${t.portal.removeItem} ${line.name}`}
                      className="min-h-[36px] min-w-[36px] rounded-[4px] text-[#B91C1C] hover:bg-[#FEF2F2] inline-flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {prod && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => stepQty(prod, -1)}
                      aria-label={`Decrease ${prod.nameEn} in cart`}
                      className="min-h-[36px] min-w-[36px] rounded-full border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] inline-flex items-center justify-center"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono-num text-[13px] font-semibold px-2">
                      {formatQuantity(line.quantityThousandths, unit)} {unitLabel(unit)}
                    </span>
                    <button
                      type="button"
                      onClick={() => stepQty(prod, 1)}
                      aria-label={`Increase ${prod.nameEn} in cart`}
                      className="min-h-[36px] min-w-[36px] rounded-full bg-[#047857] hover:bg-[#065F46] text-white inline-flex items-center justify-center"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div>
        <label className="block text-[12px] font-medium text-[#475569] mb-1">
          {t.portal.orderNotes}
        </label>
        <input
          type="text"
          value={orderNotes}
          onChange={(e) => setOrderNotes(e.target.value)}
          className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
        />
      </div>

      <div className="border-t border-[#E2E8F0] pt-3 space-y-1.5 text-[13px]">
        <div className="flex justify-between">
          <span className="text-[#475569]">{t.billing.subtotal}</span>
          <span className="font-mono-num">{formatPaise(totals.subtotalPaise)}</span>
        </div>
        {totals.totalTaxPaise > 0 && (
          <div className="flex justify-between">
            <span className="text-[#475569]">{t.reports.totalTax}</span>
            <span className="font-mono-num">{formatPaise(totals.totalTaxPaise)}</span>
          </div>
        )}
        <div className="flex justify-between pt-2 border-t border-[#CBD5E1] text-[16px] font-semibold">
          <span>{t.billing.grandTotal}</span>
          <span className="font-mono-num">{formatPaise(totals.grandTotalPaise)}</span>
        </div>
      </div>

      <button
        type="button"
        disabled={cart.length === 0 || placing}
        onClick={() => void openPaymentModal(null)}
        className="w-full min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold disabled:opacity-45"
      >
        {t.portal.proceedToPay} {cart.length > 0 ? `• ${formatPaise(totals.grandTotalPaise)}` : ""}
      </button>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Customer Header */}
      <header className="sticky top-0 z-30 bg-[#047857] text-white">
        <div className="max-w-[1200px] mx-auto px-4 md:px-6 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[16px] md:text-[18px] font-semibold truncate">
              {customer.name} • {t.portal.title}
            </div>
            <div className="text-[12px] text-white/90 truncate flex items-center gap-1.5">
              <Store className="w-3.5 h-3.5 shrink-0" />
              <span>{customer.seller.businessName}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Persistent Cart Trigger visible on every tab */}
            <button
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              aria-label={`${t.portal.cartButton} (${cart.length})`}
              className="min-h-[44px] px-3 rounded-[4px] bg-white text-[#047857] hover:bg-[#ECFDF5] font-semibold text-[13px] inline-flex items-center gap-2"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>{t.portal.cartButton} ({cart.length})</span>
              {cart.length > 0 && (
                <span className="font-mono-num text-[12px] px-1.5 py-0.5 rounded-[4px] bg-[#ECFDF5]">
                  {formatPaise(totals.grandTotalPaise)}
                </span>
              )}
            </button>

            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 h-8 rounded-[8px] bg-white/15 text-white text-[12px] font-medium">
              <Radio className="w-3.5 h-3.5" />
              <span>{liveConnected ? t.portal.liveConnected : t.portal.liveReconnecting}</span>
            </span>

            <select
              aria-label={t.onboarding.preferredLanguage}
              value={lang}
              onChange={(e) => handleLangChange(e.target.value as AppLanguage)}
              className="h-[44px] py-0 px-2.5 rounded-[4px] border border-white/30 bg-white text-[#0F172A] text-[12px] font-medium"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.nativeLabel}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[44px] px-3 rounded-[4px] bg-white/15 hover:bg-white/25 text-white inline-flex items-center gap-1.5 text-[12px] font-semibold"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">{t.nav.logout}</span>
            </button>
          </div>
        </div>

        <nav className="bg-white text-[#0F172A] border-b border-[#E2E8F0]">
          <div className="max-w-[1200px] mx-auto px-4 md:px-6 flex gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setTab("shop")}
              className={`min-h-[44px] px-4 py-2 text-[14px] font-semibold whitespace-nowrap inline-flex items-center gap-2 border-b-2 ${
                tab === "shop"
                  ? "border-[#047857] text-[#047857]"
                  : "border-transparent text-[#475569] hover:text-[#0F172A]"
              }`}
            >
              <ShoppingBasket className="w-4 h-4" />
              <span>
                {t.portal.shopTab}
                {cart.length > 0 ? ` (${cart.length})` : ""}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab("overview")}
              className={`min-h-[44px] px-4 py-2 text-[14px] font-semibold whitespace-nowrap inline-flex items-center gap-2 border-b-2 ${
                tab === "overview"
                  ? "border-[#047857] text-[#047857]"
                  : "border-transparent text-[#475569] hover:text-[#0F172A]"
              }`}
            >
              <Wallet className="w-4 h-4" />
              <span>{t.portal.overviewTab}</span>
            </button>
          </div>
        </nav>
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 md:px-6 py-5 space-y-5">
        {orderNotice && (
          <div
            role="status"
            className="elevation-1 p-4 bg-[#ECFDF5] border-[#047857]/30 flex flex-wrap items-center justify-between gap-3"
          >
            <span className="font-semibold text-[#047857] text-[14px]">
              {interpolate(t.portal.orderSuccess, { number: orderNotice.invoiceNumber })}
            </span>
            <button
              type="button"
              onClick={() => setPdfPreviewUrl(orderNotice.pdfUrl)}
              className="min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold text-[13px] inline-flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4" />
              {t.billing.viewPdf}
            </button>
          </div>
        )}

        {stockNotice && (
          <div role="status" className="p-3 rounded-[4px] bg-[#FFFBEB] text-[#92400E] text-[13px] font-medium">
            {stockNotice}
          </div>
        )}

        {error && !payModalOpen && (
          <div role="alert" className="p-3 rounded-[4px] bg-[#FEF2F2] text-[#B91C1C] text-[13px] font-medium">
            {error}
          </div>
        )}

        {loading ? (
          <div className="elevation-1 p-6 text-center text-[#475569]">{t.common.loading}</div>
        ) : tab === "overview" ? (
          <div className="space-y-5">
            {/* Customer Account Summary + Store UPI Pay Card */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8 elevation-1 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h1 className="text-[20px] font-semibold text-[#0F172A]">
                      {t.portal.accountDetails}
                    </h1>
                    <div className="text-[13px] text-[#475569] mt-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Phone className="w-3.5 h-3.5" />
                        <span className="font-mono-num">{customer.phone}</span>
                        {customer.gstin && (
                          <span className="font-mono-num text-[11px] px-2 py-0.5 rounded-[8px] bg-[#F1F5F9]">
                            GSTIN: {customer.gstin}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5" />
                        <span>
                          {customer.address ? `${customer.address}, ` : ""}
                          {getStateName(customer.stateCode)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("shop")}
                    className="min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold text-[13px] inline-flex items-center gap-1.5"
                  >
                    <ShoppingBasket className="w-4 h-4" />
                    {t.portal.shopTab}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E2E8F0]">
                  <div className="p-3 rounded-[4px] bg-[#F8FAFC] border border-[#E2E8F0]">
                    <div className="text-[12px] text-[#475569]">{t.customers.invoiced}</div>
                    <div className="font-mono-num text-[20px] font-bold mt-1">
                      {formatPaise(summary.totalInvoicedPaise)}
                    </div>
                  </div>
                  <div className="p-3 rounded-[4px] bg-[#ECFDF5] border border-[#047857]/20">
                    <div className="text-[12px] text-[#047857]">{t.customers.paid}</div>
                    <div className="font-mono-num text-[20px] font-bold text-[#047857] mt-1">
                      {formatPaise(summary.totalPaidPaise)}
                    </div>
                  </div>
                  <div
                    className={`p-3 rounded-[4px] border ${
                      summary.outstandingPaise > 0
                        ? "bg-[#FEF2F2] border-[#B91C1C]/20"
                        : "bg-[#ECFDF5] border-[#047857]/20"
                    }`}
                  >
                    <div className="text-[12px] text-[#475569]">{t.customers.outstanding}</div>
                    <div
                      className={`font-mono-num text-[20px] font-bold mt-1 ${
                        summary.outstandingPaise > 0 ? "text-[#B91C1C]" : "text-[#047857]"
                      }`}
                    >
                      {formatPaise(summary.outstandingPaise)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-4 elevation-1 p-4 sm:p-5 flex flex-col justify-between">
                <div>
                  <h2 className="text-[16px] font-semibold text-[#0F172A]">
                    {t.portal.scanUpiTitle}
                  </h2>
                  <p className="text-[12px] text-[#475569] mt-0.5 font-mono-num">
                    {customer.seller.businessName} • {storeUpiId}
                  </p>
                </div>

                {summary.outstandingPaise > 0 && summary.upiQrDataUrl ? (
                  <div className="flex flex-col items-center gap-2 pt-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={summary.upiQrDataUrl}
                      alt="UPI Payment QR"
                      className="w-32 h-32 border border-[#E2E8F0] rounded-[4px]"
                    />
                    <span className="font-mono-num text-[13px] font-semibold text-[#0F172A]">
                      {formatPaise(summary.outstandingPaise)}
                    </span>
                  </div>
                ) : (
                  <div className="py-6 flex flex-col items-center justify-center text-center gap-2 text-[#047857]">
                    <CheckCircle2 className="w-8 h-8" />
                    <span className="text-[13px] font-medium">{t.portal.noBalanceDue}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Customer Bills & Receipts Cards */}
            <div className="elevation-1 p-4 sm:p-5 space-y-3">
              <h2 className="text-[18px] font-semibold text-[#0F172A]">
                {t.portal.invoicesTab} ({invoices.length})
              </h2>
              {invoices.length === 0 ? (
                <div className="p-6 text-center text-[#475569] border border-dashed border-[#CBD5E1] rounded-[4px]">
                  {t.invoices.noInvoices}
                </div>
              ) : (
                <div className="space-y-3">
                  {invoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-3.5 rounded-[4px] border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num font-semibold text-[14px]">
                            {inv.invoiceNumber}
                          </span>
                          <span className="font-mono-num text-[12px] text-[#475569]">
                            {inv.issuedAt.slice(0, 10)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-[8px] text-[11px] font-semibold ${
                              inv.paymentStatus === "PAID"
                                ? "bg-[#ECFDF5] text-[#047857]"
                                : inv.paymentStatus === "CANCELLED"
                                  ? "bg-[#FEF2F2] text-[#B91C1C]"
                                  : "bg-[#FFFBEB] text-[#92400E]"
                            }`}
                          >
                            {inv.paymentStatus}
                          </span>
                          {inv.upiClaimStatus === "PENDING_OWNER_CONFIRMATION" &&
                            inv.paymentStatus !== "PAID" && (
                              <span className="px-2 py-0.5 rounded-[8px] bg-[#ECFDF5] text-[#047857] text-[11px] font-semibold">
                                {t.portal.awaitingOwnerConfirm}
                              </span>
                            )}
                          {inv.upiClaimStatus === "REJECTED" &&
                            inv.paymentStatus !== "PAID" && (
                              <span className="px-2 py-0.5 rounded-[8px] bg-[#FEF2F2] text-[#B91C1C] text-[11px] font-semibold">
                                UPI Claim Rejected • Retry Pay
                              </span>
                            )}
                        </div>
                        <div className="text-[12px] text-[#475569]">
                          {inv.items
                            .map(
                              (it) =>
                                `${it.nameSnapshot} (${formatQuantity(it.quantityThousandths, it.unitSnapshot)} ${unitLabel(it.unitSnapshot)})`,
                            )
                            .join(", ")}
                        </div>
                        {inv.customerUpiId && (
                          <div className="text-[11px] text-[#475569] font-mono-num">
                            UPI: {inv.upiApp} ({inv.customerUpiId})
                            {inv.upiReference ? ` • Ref: ${inv.upiReference}` : ""}
                          </div>
                        )}
                        {inv.cancellationReason && (
                          <div className="text-[12px] text-[#B91C1C]">
                            Cancelled: {inv.cancellationReason}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 justify-between sm:justify-end flex-wrap">
                        <span className="font-mono-num text-[16px] font-bold text-[#0F172A] mr-2">
                          {formatPaise(inv.grandTotalPaise)}
                        </span>
                        <button
                          type="button"
                          onClick={() => openInvoicePdf(inv.id)}
                          className="min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] inline-flex items-center gap-1.5 text-[12px] font-semibold"
                        >
                          <FileText className="w-4 h-4" />
                          <span>PDF</span>
                        </button>
                        {inv.paymentStatus !== "PAID" &&
                          inv.paymentStatus !== "CANCELLED" && (
                            <button
                              type="button"
                              onClick={() => void openPaymentModal(inv)}
                              className="min-h-[44px] px-3 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white inline-flex items-center gap-1.5 text-[12px] font-semibold"
                            >
                              <Smartphone className="w-3.5 h-3.5" />
                              <span>{t.portal.payViaUpi}</span>
                            </button>
                          )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Payment History */}
            <div className="elevation-1 overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#E2E8F0] font-semibold text-[16px]">
                {t.portal.paymentHistory}
              </div>
              {payments.length === 0 ? (
                <div className="p-6 text-center text-[#475569]">{t.common.noData}</div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[12px] font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">{t.customers.paymentMethod}</th>
                      <th className="py-2.5 px-3">{t.customers.reference}</th>
                      <th className="py-2.5 px-3 text-right">{t.customers.paymentAmount}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-[13px]">
                    {payments.map((pay, idx) => (
                      <tr key={pay.id} className={`data-row ${idx % 2 === 1 ? "bg-[#F8FAFC]" : "bg-white"}`}>
                        <td className="py-2 px-3 font-mono-num text-[#475569]">
                          {pay.paidAt.slice(0, 10)}
                        </td>
                        <td className="py-2 px-3 font-medium">{pay.method}</td>
                        <td className="py-2 px-3 text-[#475569]">{pay.reference ?? "—"}</td>
                        <td className="py-2 px-3 text-right font-mono-num font-semibold text-[#047857]">
                          {formatPaise(pay.amountPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        ) : (
          /* Blinkit / Amazon Fresh Storefront + Live Synchronized Cart */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-8 space-y-4">
              <div className="elevation-1 p-3 space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t.catalogue.searchPlaceholder}
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-[4px] border border-[#CBD5E1]"
                  />
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`min-h-[44px] px-3 rounded-[8px] text-[13px] font-medium whitespace-nowrap border ${
                        categoryFilter === cat
                          ? "bg-[#047857] text-white border-[#047857]"
                          : "bg-white text-[#475569] border-[#CBD5E1]"
                      }`}
                    >
                      {cat === "ALL" ? t.catalogue.allCategories : cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {filteredCatalogue.length === 0 ? (
                  <div className="sm:col-span-2 xl:col-span-3 elevation-1 p-6 text-center text-[14px] text-[#475569]">
                    {t.common.noData}
                  </div>
                ) : (
                  filteredCatalogue.map((p) => {
                    const qty = cartMap.get(p.id) ?? 0;
                    const outOfStock = p.currentStockBaseUnits <= 0;
                    const lowStock =
                      p.currentStockBaseUnits > 0 &&
                      p.currentStockBaseUnits <= p.lowStockThresholdBase;
                    const isSharedHighlight = sharedProductId === p.id;
                    const shareMenuOpen = shareMenuProductId === p.id;
                    const sharePayload = buildProductSharePayload(p);

                    return (
                      <div
                        key={p.id}
                        className={`elevation-1 overflow-hidden h-full flex flex-col justify-between relative ${
                          isSharedHighlight
                            ? "border-[#047857] ring-2 ring-[#047857]/35"
                            : qty > 0
                              ? "border-[#047857] ring-1 ring-[#047857]/20"
                              : ""
                        }`}
                      >
                        {/* Large Amazon-style Product Photo Header */}
                        <div>
                          <div className="relative">
                            <ProductThumbnail
                              name={getLocalizedProductName(p, lang)}
                              category={p.category}
                              imageUrl={p.imageUrl}
                              size="card"
                            />
                            <span
                              className={`absolute top-2.5 left-2.5 text-[10px] font-semibold px-2 py-0.5 rounded-[8px] shadow-xs ${
                                outOfStock
                                  ? "bg-[#FEF2F2] text-[#B91C1C]"
                                  : lowStock
                                    ? "bg-[#FFFBEB] text-[#92400E]"
                                    : "bg-[#ECFDF5] text-[#047857]"
                              }`}
                            >
                              {outOfStock
                                ? t.portal.outOfStock
                                : lowStock
                                  ? t.portal.lowStock
                                  : t.portal.inStock}
                            </span>

                            <button
                              type="button"
                              onClick={() => void handleShareProduct(p)}
                              aria-label={`Share ${p.nameEn}`}
                              title={`Share ${p.nameEn}`}
                              className="absolute top-2 right-2 min-h-[36px] min-w-[36px] px-2 rounded-full border border-[#CBD5E1] bg-white/95 hover:bg-white text-[#475569] hover:text-[#047857] inline-flex items-center justify-center gap-1 text-[11px] font-semibold shadow-xs"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>

                            {isSharedHighlight && (
                              <span className="absolute bottom-2 left-2.5 text-[10px] font-semibold px-2 py-0.5 rounded-[8px] bg-[#047857] text-white">
                                Shared Item
                              </span>
                            )}
                            {qty > 0 && (
                              <span className="absolute bottom-2 right-2.5 text-[10px] font-semibold px-2 py-0.5 rounded-[8px] bg-[#047857] text-white">
                                {t.portal.inCartLabel}: {formatQuantity(qty, p.unit)} {unitLabel(p.unit)}
                              </span>
                            )}
                          </div>

                          {shareMenuOpen && (
                            <div className="mx-3 mt-2.5 p-2 rounded-[4px] bg-[#F8FAFC] border border-[#CBD5E1] flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                              <a
                                href={`https://wa.me/?text=${encodeURIComponent(sharePayload.text)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="min-h-[32px] px-2.5 rounded-[4px] bg-[#047857] text-white font-semibold inline-flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>WhatsApp</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => void handleCopyProductShareLink(p)}
                                className="min-h-[32px] px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] font-medium inline-flex items-center gap-1"
                              >
                                {copiedShareId === p.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-[#047857]" />
                                    <span>Link Copied!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy Link</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}

                          {/* Bottom Amazon-style Product Name in Small Text + Price */}
                          <div className="p-3 pb-1.5 space-y-1">
                            <h3 className="text-[12px] leading-4 font-medium text-[#0F172A] line-clamp-2 min-h-[32px]">
                              {getLocalizedProductName(p, lang)}
                            </h3>
                            <div className="text-[11px] text-[#64748B]">
                              {p.category} • {unitLabel(p.unit)}
                            </div>
                            <div className="font-mono-num text-[17px] font-bold text-[#0F172A] pt-0.5">
                              {p.sellingPricePaise !== null
                                ? `${formatPaise(p.sellingPricePaise)}`
                                : "—"}
                              {p.sellingPricePaise !== null && (
                                <span className="text-[11px] font-normal text-[#475569]">
                                  {" "}
                                  / {unitLabel(p.unit)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="px-3 pb-3 pt-1">
                        {qty === 0 ? (
                          <button
                            type="button"
                            disabled={outOfStock || p.sellingPricePaise === null}
                            onClick={() => stepQty(p, 1)}
                            aria-label={`Increase ${p.nameEn}`}
                            className="w-full min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold text-[13px] disabled:opacity-45"
                          >
                            + {t.portal.addToBasket}
                          </button>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => stepQty(p, -1)}
                              aria-label={`Decrease ${p.nameEn}`}
                              className="touch-target rounded-full border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] inline-flex items-center justify-center"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <input
                              type="text"
                              inputMode={allowsDecimalQuantity(p.unit) ? "decimal" : "numeric"}
                              aria-label={`Quantity for ${p.nameEn}`}
                              value={formatQuantity(qty, p.unit)}
                              onChange={(e) =>
                                setQty(
                                  p.id,
                                  e.target.value.trim()
                                    ? parseQuantityInputToThousandths(e.target.value, p.unit)
                                    : 0,
                                )
                              }
                              className="flex-1 min-w-0 min-h-[44px] px-2 rounded-[4px] border border-[#CBD5E1] font-mono-num text-center"
                            />
                            <button
                              type="button"
                              onClick={() => stepQty(p, 1)}
                              aria-label={`Increase ${p.nameEn}`}
                              className="touch-target rounded-full bg-[#047857] hover:bg-[#065F46] text-white inline-flex items-center justify-center"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setQty(p.id, 0)}
                              aria-label={`${t.portal.removeItem} ${p.nameEn}`}
                              className="touch-target rounded-[4px] border border-[#CBD5E1] text-[#B91C1C] hover:bg-[#FEF2F2] inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <aside className="hidden lg:block lg:col-span-4 elevation-1 p-4 sticky top-[132px]">
              {cartItemsPanel}
            </aside>
          </div>
        )}
      </main>

      {/* Mobile Floating Cart Bar when items are in basket (<1024px) */}
      {cart.length > 0 && (
        <div className="lg:hidden sticky bottom-0 z-30 elevation-2 bg-white px-4 py-2 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setCartDrawerOpen(true)}
            className="min-h-[44px] text-left flex-1"
          >
            <div className="text-[12px] text-[#475569]">
              {interpolate(t.billing.itemsCount, { count: cart.length })} • {t.portal.cartButton}
            </div>
            <div className="font-mono-num text-[16px] font-bold text-[#0F172A]">
              {formatPaise(totals.grandTotalPaise)}
            </div>
          </button>
          <button
            type="button"
            disabled={placing}
            onClick={() => void openPaymentModal(null)}
            className="min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold text-[13px]"
          >
            {t.portal.proceedToPay}
          </button>
        </div>
      )}

      {/* Slide-Over Cart Drawer (accessible from ANY tab) */}
      {cartDrawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={t.portal.basketTitle}
        >
          <div className="elevation-3 w-full max-w-[420px] h-full bg-white p-4 sm:p-5 overflow-y-auto flex flex-col">
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setCartDrawerOpen(false)}
                aria-label={t.common.close}
                className="min-h-[44px] min-w-[44px] rounded-[4px] hover:bg-[#F1F5F9] inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {cartItemsPanel}
          </div>
        </div>
      )}

      {/* UPI Payment Modal (PhonePe / Google Pay / Paytm / BHIM + QR + msgowrish@sbi) */}
      {payModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t.portal.upiModalTitle}
        >
          <div className="elevation-3 w-full max-w-[520px] max-h-[92vh] overflow-y-auto rounded-[4px] p-4 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[18px] font-semibold text-[#0F172A]">
                  {t.portal.upiModalTitle}
                </h2>
                <p className="text-[13px] text-[#475569]">
                  {customer.seller.businessName}
                  {payTargetInvoice ? ` • ${payTargetInvoice.invoiceNumber}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPayModalOpen(false);
                  setUpiAppLaunched(false);
                  setReturnedFromUpiApp(false);
                  try {
                    window.localStorage.removeItem(pendingUpiStorageKey);
                  } catch {
                    // Ignore
                  }
                  setError(null);
                }}
                aria-label={t.common.close}
                className="min-h-[44px] min-w-[44px] rounded-[4px] hover:bg-[#F1F5F9] inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div role="alert" className="p-3 rounded-[4px] bg-[#FEF2F2] text-[#B91C1C] text-[13px] font-medium">
                {error}
              </div>
            )}

            {/* Amount & Store Payee UPI ID + QR */}
            <div className="p-4 rounded-[4px] bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col sm:flex-row items-center gap-4">
              {upiQrInfo?.qrDataUrl && (
                <div className="flex flex-col items-center gap-2 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={upiQrInfo.qrDataUrl}
                    alt="Store UPI QR Code"
                    className="w-40 h-40 border border-[#CBD5E1] rounded-[4px] bg-white"
                  />
                  <a
                    href={upiQrInfo.qrDataUrl}
                    download={`agritrade-upi-qr.png`}
                    className="min-h-[34px] px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[11px] font-semibold text-[#0F172A] inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5 text-[#047857]" />
                    <span>Save QR to Scan</span>
                  </a>
                </div>
              )}
              <div className="space-y-2 text-center sm:text-left flex-1 min-w-0">
                <div className="text-[12px] text-[#475569]">{t.billing.grandTotal}</div>
                <div className="font-mono-num text-[24px] font-bold text-[#0F172A]">
                  {formatPaise(
                    payTargetInvoice ? payTargetInvoice.grandTotalPaise : totals.grandTotalPaise,
                  )}
                </div>
                <div className="text-[12px] text-[#475569]">{t.portal.payingToUpi}</div>
                <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                  <span className="font-mono-num font-semibold text-[14px] px-2.5 py-1 rounded-[4px] bg-white border border-[#CBD5E1]">
                    {upiQrInfo?.payeeUpiId || storeUpiId}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="min-h-[36px] px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[12px] font-medium inline-flex items-center gap-1"
                  >
                    {copiedUpi ? <Check className="w-3.5 h-3.5 text-[#047857]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedUpi ? t.portal.copied : t.portal.copyUpi}</span>
                  </button>
                </div>
                {(upiQrInfo?.payeePhone || customer.seller.phone) && (
                  <div className="text-[12px] text-[#475569] font-mono-num">
                    Or pay to Mobile #: <strong className="text-[#0F172A]">{upiQrInfo?.payeePhone || customer.seller.phone}</strong>
                  </div>
                )}
              </div>
            </div>
            <p className="text-[11px] leading-4 text-[#475569] bg-[#FFFBEB] border border-[#F59E0B]/25 rounded-[4px] p-2.5">
              Personal UPI safety note: If your UPI app flags a browser-redirect link under NPCI Risk Policy, tap <strong>Save QR to Scan</strong> and scan from Gallery inside your app (or pay directly via the UPI ID / Mobile # above).
            </p>

            {/* UPI App Picker: PhonePe, Google Pay, Paytm, BHIM */}
            <div className="space-y-2">
              <div className="text-[13px] font-semibold text-[#0F172A]">
                {t.portal.chooseUpiApp}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {UPI_APPS.map((app) => {
                  const active = selectedUpiApp === app.id;
                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => setSelectedUpiApp(app.id)}
                      className={`min-h-[44px] px-2.5 rounded-[4px] border text-[13px] font-semibold transition-colors ${
                        active
                          ? "bg-[#ECFDF5] border-[#047857] text-[#047857]"
                          : "bg-white border-[#CBD5E1] text-[#0F172A] hover:bg-[#F1F5F9]"
                      }`}
                    >
                      {app.label}
                    </button>
                  );
                })}
              </div>

              {upiQrInfo && (
                <a
                  href={getSelectedAppHref()}
                  onClick={handleLaunchUpiApp}
                  className="w-full min-h-[44px] px-4 rounded-[4px] border border-[#047857] text-[#047857] bg-[#ECFDF5]/60 hover:bg-[#ECFDF5] font-semibold text-[13px] inline-flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{interpolate(t.portal.openUpiApp, { app: selectedUpiApp })}</span>
                </a>
              )}
            </div>

            {/* Returned-from-UPI-app Verification Guidance */}
            {(upiAppLaunched || returnedFromUpiApp) && (
              <div
                role="status"
                className="p-3 rounded-[4px] bg-[#ECFDF5] border border-[#047857]/30 text-[12px] text-[#047857] space-y-1"
              >
                <div className="font-semibold">
                  {returnedFromUpiApp
                    ? `Welcome back from ${selectedUpiApp}! Enter your UPI ID & 12-digit Transaction ID (UTR) below to verify and place your order.`
                    : `Launched ${selectedUpiApp}. Once payment completes in your app, return to this tab and submit your UPI ID & Transaction ID (UTR) below.`}
                </div>
                <div className="text-[#475569]">
                  Direct P2P UPI ({upiQrInfo?.payeeUpiId || storeUpiId}) is verified using your Transaction ID (UTR) + live Store Owner confirmation.
                </div>
              </div>
            )}

            {/* Customer's Own UPI ID + UTR Reference */}
            <div className="space-y-3 pt-1">
              <div>
                <label htmlFor="cust-upi-input" className="block text-[12px] font-medium mb-1">
                  {t.portal.yourUpiIdLabel}
                </label>
                <input
                  id="cust-upi-input"
                  type="text"
                  value={customerUpiId}
                  onChange={(e) => setCustomerUpiId(e.target.value.trim())}
                  placeholder={t.portal.yourUpiIdPlaceholder}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="cust-utr-input" className="block text-[12px] font-medium mb-1">
                  {t.portal.utrLabel}
                </label>
                <input
                  id="cust-utr-input"
                  type="text"
                  value={utrRef}
                  onChange={(e) => setUtrRef(e.target.value)}
                  placeholder={t.portal.utrPlaceholder}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
                />
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 pt-2">
              <button
                type="button"
                disabled={placing}
                onClick={() => void handleSubmitOrder("UPI_INITIATED")}
                className="w-full min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold disabled:opacity-50"
              >
                {placing
                  ? t.portal.placingOrder
                  : payTargetInvoice
                    ? t.portal.confirmExistingUpiPaid
                    : t.portal.confirmUpiPaid}
              </button>

              {!payTargetInvoice && (
                <button
                  type="button"
                  disabled={placing}
                  onClick={() => void handleSubmitOrder("CREDIT")}
                  className="w-full min-h-[44px] px-4 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#0F172A] font-medium text-[13px]"
                >
                  {t.portal.orderOnCredit}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {pdfPreviewUrl && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="elevation-3 w-full max-w-[820px] h-[85vh] rounded-[4px] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
              <span className="font-semibold text-[#0F172A]">{t.invoices.previewPdf}</span>
              <div className="flex gap-2">
                <a
                  href={pdfPreviewUrl}
                  download
                  className="min-h-[44px] px-3.5 rounded-[4px] bg-[#047857] text-white font-semibold inline-flex items-center text-[13px]"
                >
                  {t.invoices.downloadPdf}
                </a>
                <button
                  type="button"
                  onClick={() => setPdfPreviewUrl(null)}
                  className="min-h-[44px] px-3.5 rounded-[4px] border border-[#CBD5E1] bg-white font-medium text-[13px]"
                >
                  {t.common.close}
                </button>
              </div>
            </div>
            <iframe
              src={pdfPreviewUrl}
              title="Invoice PDF Preview"
              className="flex-1 w-full bg-[#F8FAFC]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
