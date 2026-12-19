"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import {
  Search,
  Minus,
  Plus,
  ShoppingBag,
  ChevronUp,
  ChevronDown,
  AlertTriangle,
  FileText,
  Printer,
  Share2,
  UserPlus,
  Trash2,
  QrCode,
  CheckCircle2,
  X,
} from "lucide-react";
import { AppShell, type SellerSummary } from "@/components/AppShell";
import { ProductThumbnail } from "@/components/ProductThumbnail";
import { getDictionary, getLocalizedProductName, interpolate, type AppLanguage } from "@/i18n";
import { calculateInvoiceTotals } from "@/lib/gst-engine";
import { formatPaise } from "@/lib/money";
import { INDIAN_STATES, getStateName, validateGstin } from "@/lib/states";
import {
  allowsDecimalQuantity,
  formatBaseStock,
  formatQuantity,
  parseQuantityInputToThousandths,
  quantityThousandthsToBaseUnits,
  unitLabel,
  type UnitCode,
} from "@/lib/units";
import {
  createOfflineClientId,
  enqueueOfflineInvoice,
  nextProvisionalOfflineNumber,
} from "@/lib/offline-queue";
import { useStoreRealtimeListener } from "@/lib/use-realtime";
import type { ProductRow } from "@/components/CatalogueClient";

interface CustomerRow {
  id: string;
  name: string;
  phone: string;
  stateCode: string;
  gstin: string | null;
}

interface CartItem {
  productId: string;
  quantityThousandths: number;
}

interface CreatedInvoiceReceipt {
  id?: string;
  invoiceNumber: string;
  grandTotalPaise: number;
  documentType: string;
  pdfUrl?: string;
  offlineProvisional?: boolean;
}

export function BillingClient({ seller }: { seller: SellerSummary }) {
  const [lang, setLang] = useState<AppLanguage>(seller.preferredLanguage);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [placeOfSupplyState, setPlaceOfSupplyState] = useState<string>(seller.stateCode);
  const [paymentStatus, setPaymentStatus] = useState<"PAID" | "UNPAID">("PAID");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "UPI">("CASH");

  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<CreatedInvoiceReceipt | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);

  // In-shop UPI QR Collection Modal
  const [upiCollectOpen, setUpiCollectOpen] = useState(false);
  const [upiQrPayload, setUpiQrPayload] = useState<{
    payeeUpiId: string;
    qrDataUrl: string;
    amountStr: string;
  } | null>(null);
  const [upiCollectRef, setUpiCollectRef] = useState("");
  const [loadingQr, setLoadingQr] = useState(false);

  // Quick Add Customer Modal
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("");
  const [newCustState, setNewCustState] = useState(seller.stateCode);
  const [newCustGstin, setNewCustGstin] = useState("");
  const [newCustError, setNewCustError] = useState<string | null>(null);

  const t = getDictionary(lang);
  const cartStorageKey = `agritrade_cart_v1_${seller.id}`;

  const loadData = useCallback(async () => {
    try {
      const [prodRes, custRes] = await Promise.all([
        fetch("/api/products"),
        fetch("/api/customers"),
      ]);
      if (prodRes.ok) {
        const pd = (await prodRes.json()) as { products: ProductRow[] };
        setProducts(pd.products);
      }
      if (custRes.ok) {
        const cd = (await custRes.json()) as { customers: CustomerRow[] };
        setCustomers(cd.customers);
      }
    } catch {
      // Offline: service worker serves cached /api/products and /api/customers
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      try {
        const raw = window.localStorage.getItem(cartStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setCart(parsed);
        }
      } catch {
        // Ignore malformed localStorage
      }
    }, 0);

    Promise.all([fetch("/api/products"), fetch("/api/customers")])
      .then(async ([prodRes, custRes]) => {
        if (!active) return;
        if (prodRes.ok) {
          const pd = (await prodRes.json()) as { products: ProductRow[] };
          if (active) setProducts(pd.products);
        }
        if (custRes.ok) {
          const cd = (await custRes.json()) as { customers: CustomerRow[] };
          if (active) setCustomers(cd.customers);
        }
      })
      .catch(() => {
        // Offline: service worker serves cached /api/products and /api/customers
      });

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [cartStorageKey]);

  useStoreRealtimeListener(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(cartStorageKey, JSON.stringify(cart));
    } catch {
      // Ignore quota issues
    }
  }, [cart, cartStorageKey]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const categories = useMemo(
    () => ["ALL", ...new Set(products.map((p) => p.category))],
    [products],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== "ALL" && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.nameEn.toLowerCase().includes(q) ||
        p.nameTa.toLowerCase().includes(q) ||
        p.nameTe.toLowerCase().includes(q) ||
        p.nameHi.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter]);

  const cartQtyMap = useMemo(
    () => new Map(cart.map((c) => [c.productId, c.quantityThousandths])),
    [cart],
  );

  function setProductQty(productId: string, nextThousandths: number) {
    setCart((prev) => {
      if (nextThousandths <= 0) {
        return prev.filter((item) => item.productId !== productId);
      }
      const exists = prev.some((item) => item.productId === productId);
      if (exists) {
        return prev.map((item) =>
          item.productId === productId
            ? { ...item, quantityThousandths: nextThousandths }
            : item,
        );
      }
      return [...prev, { productId, quantityThousandths: nextThousandths }];
    });
  }

  function stepQty(product: ProductRow, deltaSign: 1 | -1) {
    const current = cartQtyMap.get(product.id) ?? 0;
    const step = allowsDecimalQuantity(product.unit) ? 500 : 1000;
    const next = Math.max(0, current + deltaSign * step);
    setProductQty(product.id, next);
  }

  // Always compute totals using the shared pure GST engine from Prompt 6!
  const totals = useMemo(() => {
    const engineItems = cart
      .map((entry) => {
        const p = productMap.get(entry.productId);
        if (!p) return null;
        return {
          productId: p.id,
          name: getLocalizedProductName(p, lang),
          hsnCode: p.hsnCode,
          unit: p.unit,
          quantityThousandths: entry.quantityThousandths,
          unitPricePaise: p.todayPricePaise ?? 0,
          gstRateBps: p.gstRateBps,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return calculateInvoiceTotals({
      sellerStateCode: seller.stateCode,
      placeOfSupplyStateCode: placeOfSupplyState,
      sellerTaxMode: seller.taxMode,
      roundOffEnabled: seller.roundOffEnabled,
      items: engineItems,
    });
  }, [cart, productMap, lang, seller.stateCode, placeOfSupplyState, seller.taxMode, seller.roundOffEnabled]);

  const stockWarnings = useMemo(() => {
    const warnings: Array<{ productId: string; name: string; available: string }> = [];
    for (const item of cart) {
      const p = productMap.get(item.productId);
      if (!p) continue;
      const neededBase = quantityThousandthsToBaseUnits(item.quantityThousandths, p.unit);
      if (p.currentStockBaseUnits - neededBase < 0) {
        warnings.push({
          productId: p.id,
          name: getLocalizedProductName(p, lang),
          available: formatBaseStock(p.currentStockBaseUnits, p.unit),
        });
      }
    }
    return warnings;
  }, [cart, productMap, lang]);

  function handleCustomerSelect(custId: string) {
    setSelectedCustomerId(custId);
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setPlaceOfSupplyState(found.stateCode);
    } else {
      setPlaceOfSupplyState(seller.stateCode);
    }
  }

  async function handleGenerateInvoice() {
    if (cart.length === 0 || submitting) return;
    if (paymentStatus === "PAID" && paymentMethod === "UPI") {
      await openInShopUpiQr();
      return;
    }
    await submitInvoiceRequest(paymentStatus, paymentMethod);
  }

  async function openInShopUpiQr() {
    setError(null);
    setUpiCollectRef("");
    setUpiCollectOpen(true);
    setLoadingQr(true);
    try {
      const custName = customers.find((c) => c.id === selectedCustomerId)?.name || t.billing.walkIn;
      const res = await fetch(
        `/api/seller/upi-qr?amountPaise=${totals.grandTotalPaise}&note=${encodeURIComponent(`Bill - ${custName}`)}`,
        { cache: "no-store" },
      );
      if (res.ok) {
        const data = await res.json();
        setUpiQrPayload({
          payeeUpiId: data.payeeUpiId,
          qrDataUrl: data.qrDataUrl,
          amountStr: data.amountStr,
        });
      }
    } catch {
      // Keep modal open even offline; shows UPI ID text
    } finally {
      setLoadingQr(false);
    }
  }

  async function submitInvoiceRequest(
    finalStatus: "PAID" | "UNPAID",
    finalMethod: "CASH" | "UPI",
    upiRefNote?: string,
  ) {
    if (cart.length === 0 || submitting) return;
    setError(null);
    setReceipt(null);
    setSubmitting(true);

    const payload = {
      customerId: selectedCustomerId || null,
      placeOfSupplyState,
      paymentStatus: finalStatus,
      paymentMethod: finalMethod,
      ...(upiRefNote?.trim() ? { notes: `UPI Ref: ${upiRefNote.trim()}` } : {}),
      items: cart.map((c) => ({
        productId: c.productId,
        quantityThousandths: c.quantityThousandths,
        offlineUnitPricePaise: productMap.get(c.productId)?.todayPricePaise ?? 0,
      })),
    };

    try {
      if (!navigator.onLine) {
        throw new Error("OFFLINE");
      }

      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.error);
        return;
      }

      setReceipt({
        id: data.invoice.id,
        invoiceNumber: data.invoice.invoiceNumber,
        grandTotalPaise: data.invoice.grandTotalPaise,
        documentType: data.invoice.documentType,
        pdfUrl: data.pdfUrl,
      });
      setUpiCollectOpen(false);
      setUpiCollectRef("");
      setCart([]);
      setMobileSheetOpen(false);
      await loadData();
    } catch (err) {
      // Network failure or offline mode -> queue offline invoice without losing sale
      const isNetworkIssue =
        !navigator.onLine || (err instanceof Error && err.message === "OFFLINE") || err instanceof TypeError;
      if (isNetworkIssue) {
        const offlineClientId = createOfflineClientId();
        const provisionalNumber = nextProvisionalOfflineNumber();
        const customerObj = customers.find((c) => c.id === selectedCustomerId);
        enqueueOfflineInvoice({
          offlineClientId,
          provisionalNumber,
          createdAtIso: new Date().toISOString(),
          customerId: selectedCustomerId || null,
          customerName: customerObj?.name ?? t.billing.walkIn,
          placeOfSupplyState,
          paymentStatus: finalStatus,
          paymentMethod: finalMethod,
          items: cart.map((c) => {
            const p = productMap.get(c.productId);
            return {
              productId: c.productId,
              name: p ? getLocalizedProductName(p, lang) : c.productId,
              quantityThousandths: c.quantityThousandths,
              offlineUnitPricePaise: p?.todayPricePaise ?? 0,
            };
          }),
          totals,
        });
        window.dispatchEvent(new Event("agritrade-queue-updated"));
        setReceipt({
          invoiceNumber: provisionalNumber,
          grandTotalPaise: totals.grandTotalPaise,
          documentType: totals.documentType,
          offlineProvisional: true,
        });
        setUpiCollectOpen(false);
        setCart([]);
        setMobileSheetOpen(false);
      } else {
        setError(err instanceof Error ? err.message : t.common.error);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    setNewCustError(null);
    const gstCheck = validateGstin(newCustGstin);
    if (!gstCheck.valid) {
      setNewCustError(gstCheck.error ?? "Invalid GSTIN");
      return;
    }

    const res = await fetch("/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newCustName,
        phone: newCustPhone,
        stateCode: newCustState,
        gstin: newCustGstin,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNewCustError(data.error || t.common.error);
      return;
    }
    setCustomers((prev) => [...prev, data.customer]);
    setSelectedCustomerId(data.customer.id);
    setPlaceOfSupplyState(data.customer.stateCode);
    setCustModalOpen(false);
    setNewCustName("");
    setNewCustPhone("");
    setNewCustGstin("");
  }

  function buildWhatsAppShareUrl(rec: CreatedInvoiceReceipt): string {
    const text = `Invoice ${rec.invoiceNumber} from ${seller.businessName}\nTotal: ${formatPaise(rec.grandTotalPaise)}\nPay via UPI: ${seller.upiId}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  const ledgerPanel = (
    <div className="elevation-1 p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[18px] leading-6 font-semibold text-[#0F172A]">
            {t.billing.cartTitle}
          </h2>
          <p className="text-[12px] text-[#475569]">
            {totals.documentType === "BILL_OF_SUPPLY"
              ? t.billing.billOfSupply
              : t.billing.taxInvoice}{" "}
            • {interpolate(t.billing.itemsCount, { count: cart.length })}
          </p>
        </div>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={() => setCart([])}
            className="min-h-[44px] px-2.5 rounded-[4px] text-[#475569] hover:bg-[#F1F5F9] text-[12px] font-medium inline-flex items-center gap-1"
          >
            <Trash2 className="w-4 h-4" />
            {t.billing.clearCart}
          </button>
        )}
      </div>

      {/* Customer & Place of Supply */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="bill-customer" className="text-[12px] font-medium text-[#475569]">
            {t.billing.customerLabel}
          </label>
          <button
            type="button"
            onClick={() => setCustModalOpen(true)}
            className="min-h-[44px] px-2 text-[12px] font-semibold text-[#047857] hover:underline inline-flex items-center gap-1"
          >
            <UserPlus className="w-3.5 h-3.5" />
            {t.billing.addCustomer}
          </button>
        </div>
        <select
          id="bill-customer"
          value={selectedCustomerId}
          onChange={(e) => handleCustomerSelect(e.target.value)}
          className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white text-[13px]"
        >
          <option value="">{t.billing.walkIn}</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.phone})
            </option>
          ))}
        </select>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="bill-pos" className="block text-[12px] font-medium text-[#475569] mb-1">
              {t.billing.placeOfSupply}
            </label>
            <select
              id="bill-pos"
              value={placeOfSupplyState}
              onChange={(e) => setPlaceOfSupplyState(e.target.value)}
              className="w-full min-h-[44px] px-2 rounded-[4px] border border-[#CBD5E1] bg-white text-[12px]"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="bill-status" className="block text-[12px] font-medium text-[#475569] mb-1">
              {t.billing.paymentStatus}
            </label>
            <select
              id="bill-status"
              value={paymentStatus === "UNPAID" ? "UNPAID" : paymentMethod}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "UNPAID") {
                  setPaymentStatus("UNPAID");
                } else {
                  setPaymentStatus("PAID");
                  setPaymentMethod(v as "CASH" | "UPI");
                }
              }}
              className="w-full min-h-[44px] px-2 rounded-[4px] border border-[#CBD5E1] bg-white text-[12px]"
            >
              <option value="CASH">{t.billing.paid} (Cash)</option>
              <option value="UPI">UPI (Scan QR)</option>
              <option value="UNPAID">{t.billing.unpaid}</option>
            </select>
          </div>
        </div>
        {paymentStatus === "PAID" && paymentMethod === "UPI" && (
          <div className="p-2.5 rounded-[4px] bg-[#ECFDF5] border border-[#047857]/20 text-[12px] text-[#047857] flex items-center gap-2">
            <QrCode className="w-4 h-4 shrink-0" />
            <span>
              Clicking below opens the live QR code (<strong className="font-mono-num">{seller.upiId || "msgowrish@sbi"}</strong>) so your in-shop customer can scan &amp; pay before you mark it received.
            </span>
          </div>
        )}
      </div>

      {/* Low / negative stock warning (warns, does NOT block) */}
      {stockWarnings.length > 0 && (
        <div
          role="status"
          className="p-2.5 rounded-[4px] bg-[#FFFBEB] text-[#92400E] text-[12px] space-y-1"
        >
          {stockWarnings.map((w) => (
            <div key={w.productId} className="flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {w.name}: {interpolate(t.billing.lowStockWarn, { available: w.available })}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Cart Line Items */}
      {totals.lines.length === 0 ? (
        <div className="py-6 text-center text-[13px] text-[#475569] border border-dashed border-[#CBD5E1] rounded-[4px]">
          {t.billing.emptyCart}
        </div>
      ) : (
        <div className="divide-y divide-[#E2E8F0] max-h-[280px] overflow-y-auto">
          {totals.lines.map((line) => (
            <div key={line.productId} className="py-2 flex items-center justify-between gap-2 text-[13px]">
              <div className="min-w-0 flex-1">
                <div className="font-medium text-[#0F172A] truncate">{line.name}</div>
                <div className="text-[11px] text-[#475569] font-mono-num">
                  {formatQuantity(line.quantityThousandths, line.unit as UnitCode)}{" "}
                  {unitLabel(line.unit as UnitCode)} × {formatPaise(line.unitPricePaise)}
                  {line.gstRateBps > 0 ? ` (+${(line.gstRateBps / 100).toFixed(0)}% GST)` : ""}
                </div>
              </div>
              <div className="font-mono-num font-medium text-right text-[#0F172A] shrink-0">
                {formatPaise(line.lineTotalPaise)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Totals Breakdown */}
      <div className="border-t border-[#E2E8F0] pt-3 space-y-1.5 text-[13px]">
        <div className="flex justify-between">
          <span className="text-[#475569]">{t.billing.subtotal}</span>
          <span className="font-mono-num text-[#0F172A]">{formatPaise(totals.subtotalPaise)}</span>
        </div>
        {totals.documentType === "TAX_INVOICE" && (
          <>
            {totals.isInterState ? (
              <div className="flex justify-between">
                <span className="text-[#475569]">{t.billing.igst}</span>
                <span className="font-mono-num text-[#0F172A]">{formatPaise(totals.igstPaise)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-[#475569]">{t.billing.cgst}</span>
                  <span className="font-mono-num text-[#0F172A]">{formatPaise(totals.cgstPaise)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#475569]">{t.billing.sgst}</span>
                  <span className="font-mono-num text-[#0F172A]">{formatPaise(totals.sgstPaise)}</span>
                </div>
              </>
            )}
          </>
        )}
        {totals.roundOffPaise !== 0 && (
          <div className="flex justify-between">
            <span className="text-[#475569]">{t.billing.roundOff}</span>
            <span className="font-mono-num text-[#0F172A]">
              {totals.roundOffPaise > 0 ? "+" : ""}
              {formatPaise(totals.roundOffPaise)}
            </span>
          </div>
        )}
        <div className="flex justify-between pt-2 border-t border-[#CBD5E1] text-[16px] font-semibold">
          <span>{t.billing.grandTotal}</span>
          <span className="font-mono-num text-[#0F172A]">
            {formatPaise(totals.grandTotalPaise)}
          </span>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-2.5 rounded-[4px] bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-medium">
          {error}
        </div>
      )}

      <button
        type="button"
        onClick={handleGenerateInvoice}
        disabled={cart.length === 0 || submitting}
        className="w-full min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
      >
        {paymentStatus === "PAID" && paymentMethod === "UPI" && <QrCode className="w-4 h-4" />}
        <span>
          {submitting
            ? t.billing.generating
            : paymentStatus === "PAID" && paymentMethod === "UPI"
              ? "Show UPI QR & Generate Bill"
              : t.billing.generateInvoice}
        </span>
      </button>
    </div>
  );

  return (
    <AppShell seller={seller} onLanguageChanged={setLang} onSynced={loadData}>
      <div className="pb-24 md:pb-4 space-y-4">
        {/* Created Invoice Receipt Banner */}
        {receipt && (
          <div
            role="status"
            className="elevation-1 p-4 bg-[#ECFDF5] border-[#047857]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div>
              <div className="font-semibold text-[#047857] text-[15px]">
                {receipt.offlineProvisional
                  ? interpolate(t.billing.offlineQueued, { number: receipt.invoiceNumber })
                  : interpolate(t.billing.invoiceCreated, { number: receipt.invoiceNumber })}
              </div>
              <div className="text-[13px] text-[#0F172A] font-mono-num mt-0.5">
                {t.billing.grandTotal}: {formatPaise(receipt.grandTotalPaise)} ({receipt.documentType === "BILL_OF_SUPPLY" ? t.billing.billOfSupply : t.billing.taxInvoice})
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {receipt.pdfUrl && (
                <>
                  <button
                    type="button"
                    onClick={() => setPdfPreviewUrl(receipt.pdfUrl!)}
                    className="min-h-[44px] px-3.5 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold inline-flex items-center gap-1.5 text-[13px]"
                  >
                    <FileText className="w-4 h-4" />
                    {t.billing.viewPdf}
                  </button>
                  <a
                    href={buildWhatsAppShareUrl(receipt)}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-[44px] px-3.5 rounded-[4px] bg-white border border-[#CBD5E1] text-[#0F172A] font-medium inline-flex items-center gap-1.5 text-[13px]"
                  >
                    <Share2 className="w-4 h-4" />
                    {t.billing.shareWhatsApp}
                  </a>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[44px] px-3.5 rounded-[4px] bg-white border border-[#CBD5E1] text-[#0F172A] font-medium inline-flex items-center gap-1.5 text-[13px]"
                  >
                    <Printer className="w-4 h-4" />
                    {t.billing.print}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Breakpoints: Mobile single col | Tablet 60/40 | Desktop 3/5/4 (12 cols) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          {/* Desktop Left Filters (3 cols) / Mobile & Tablet Top Filters */}
          <aside className="md:col-span-12 lg:col-span-3 space-y-3">
            <div className="elevation-1 p-3 space-y-3">
              <h1 className="text-[18px] leading-6 font-semibold text-[#0F172A]">
                {t.billing.title}
              </h1>
              <div className="relative">
                <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.billing.searchPlaceholder}
                  aria-label={t.billing.searchPlaceholder}
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                />
              </div>

              <div className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1">
                {categories.map((cat) => {
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`min-h-[44px] px-3 rounded-[8px] text-[13px] font-medium text-left whitespace-nowrap border ${
                        active
                          ? "bg-[#047857] text-white border-[#047857]"
                          : "bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F1F5F9]"
                      }`}
                    >
                      {cat === "ALL" ? t.catalogue.allCategories : cat}
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* Products Grid (Mobile 1 col | Tablet 7/12 (~60%) | Desktop 5/12) */}
          <section className="md:col-span-7 lg:col-span-5 space-y-2.5">
            {filteredProducts.map((product) => {
              const qtyThousandths = cartQtyMap.get(product.id) ?? 0;
              const isDecimal = allowsDecimalQuantity(product.unit);
              const pricePaise = product.todayPricePaise ?? 0;
              const isLowStock = product.currentStockBaseUnits <= product.lowStockThresholdBase;

              return (
                <div
                  key={product.id}
                  className="elevation-1 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <ProductThumbnail
                      name={getLocalizedProductName(product, lang)}
                      category={product.category}
                      imageUrl={product.imageUrl}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isLowStock ? "bg-[#92400E]" : "bg-[#10B981]"
                          }`}
                        />
                        <span className="font-semibold text-[14px] text-[#0F172A] truncate">
                          {getLocalizedProductName(product, lang)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[12px] text-[#475569]">
                        <span className="font-mono-num font-semibold text-[#0F172A]">
                          {formatPaise(pricePaise)}/{unitLabel(product.unit)}
                        </span>
                        <span className="font-mono-num text-[11px]">
                          {product.sku}
                        </span>
                        <span>
                          GST {(product.gstRateBps / 100).toFixed(0)}%
                        </span>
                        <span>
                          Stock: {formatBaseStock(product.currentStockBaseUnits, product.unit)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Stepper: >= 44x44px, rounded stepper buttons, mono input */}
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => stepQty(product, -1)}
                      aria-label={`Decrease ${product.nameEn}`}
                      className="touch-target rounded-full border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] inline-flex items-center justify-center text-[#0F172A]"
                    >
                      <Minus className="w-4 h-4" />
                    </button>

                    <input
                      type="text"
                      inputMode={isDecimal ? "decimal" : "numeric"}
                      aria-label={`Quantity for ${product.nameEn}`}
                      value={
                        qtyThousandths > 0
                          ? formatQuantity(qtyThousandths, product.unit)
                          : ""
                      }
                      placeholder="0"
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val.trim()) {
                          setProductQty(product.id, 0);
                          return;
                        }
                        const parsed = parseQuantityInputToThousandths(val, product.unit);
                        setProductQty(product.id, parsed);
                      }}
                      className="w-16 min-h-[44px] px-2 rounded-[4px] border border-[#CBD5E1] bg-white font-mono-num text-center text-[14px] text-[#0F172A]"
                    />

                    <button
                      type="button"
                      onClick={() => stepQty(product, 1)}
                      aria-label={`Increase ${product.nameEn}`}
                      className="touch-target rounded-full bg-[#047857] hover:bg-[#065F46] text-white inline-flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Desktop & Tablet Right-hand Ledger (Tablet 5/12 (~40%) | Desktop 4/12) */}
          <aside className="hidden md:block md:col-span-5 lg:col-span-4 sticky top-[132px]">
            {ledgerPanel}
          </aside>
        </div>
      </div>

      {/* Mobile Bottom Sheet Cart (< 768px) */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-40">
        {mobileSheetOpen && (
          <div className="max-h-[75vh] overflow-y-auto px-3 pb-2 bg-[#0F172A]/35 pt-4">
            {ledgerPanel}
          </div>
        )}
        <div className="elevation-2 bg-white px-4 py-2 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setMobileSheetOpen((v) => !v)}
            className="min-h-[44px] flex-1 flex items-center justify-between text-left pr-2"
            aria-expanded={mobileSheetOpen}
          >
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-[#047857]" />
              <div>
                <div className="text-[12px] text-[#475569]">
                  {interpolate(t.billing.itemsCount, { count: cart.length })}
                </div>
                <div className="font-mono-num text-[16px] font-semibold text-[#0F172A]">
                  {formatPaise(totals.grandTotalPaise)}
                </div>
              </div>
            </div>
            {mobileSheetOpen ? (
              <ChevronDown className="w-5 h-5 text-[#475569]" />
            ) : (
              <ChevronUp className="w-5 h-5 text-[#475569]" />
            )}
          </button>

          <button
            type="button"
            onClick={handleGenerateInvoice}
            disabled={cart.length === 0 || submitting}
            className="min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold text-[13px] disabled:opacity-45"
          >
            {submitting
              ? t.billing.generating
              : paymentStatus === "PAID" && paymentMethod === "UPI"
                ? "UPI QR & Bill"
                : t.billing.generateInvoice}
          </button>
        </div>
      </div>

      {/* In-Shop Customer UPI QR Collection Modal */}
      {upiCollectOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="In-Shop UPI Payment QR"
        >
          <div className="elevation-3 w-full max-w-[460px] rounded-[4px] p-4 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[18px] font-semibold text-[#0F172A]">
                  Scan &amp; Pay via UPI (In-Shop)
                </h2>
                <p className="text-[12px] text-[#475569]">
                  Ask the customer to scan this QR code, verify payment in your UPI app, then click Mark Received.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUpiCollectOpen(false)}
                aria-label={t.common.close}
                className="min-h-[44px] min-w-[44px] rounded-[4px] hover:bg-[#F1F5F9] inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-[4px] bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col items-center text-center gap-3">
              {loadingQr ? (
                <div className="w-44 h-44 flex items-center justify-center text-[13px] text-[#475569]">
                  Generating QR...
                </div>
              ) : upiQrPayload?.qrDataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={upiQrPayload.qrDataUrl}
                  alt="In-Shop Store UPI QR Code"
                  className="w-44 h-44 border border-[#CBD5E1] rounded-[4px] bg-white"
                />
              ) : null}
              <div>
                <div className="text-[12px] text-[#475569]">{t.billing.grandTotal}</div>
                <div className="font-mono-num text-[24px] font-bold text-[#0F172A]">
                  {formatPaise(totals.grandTotalPaise)}
                </div>
                <div className="font-mono-num text-[13px] font-semibold text-[#047857] mt-0.5">
                  UPI ID: {upiQrPayload?.payeeUpiId || seller.upiId || "msgowrish@sbi"}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#475569] mb-1">
                UPI Transaction Ref / UTR (optional)
              </label>
              <input
                type="text"
                value={upiCollectRef}
                onChange={(e) => setUpiCollectRef(e.target.value)}
                placeholder="e.g. 412345678901"
                className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
              />
            </div>

            {error && (
              <div role="alert" className="p-2.5 rounded-[4px] bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-medium">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitInvoiceRequest("PAID", "UPI", upiCollectRef)}
                className="w-full min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{submitting ? t.billing.generating : "Mark Money Received & Issue Paid Bill"}</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitInvoiceRequest("UNPAID", "UPI", upiCollectRef)}
                className="w-full min-h-[44px] px-4 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#0F172A] font-medium text-[13px]"
              >
                Issue Bill as Unpaid (Verify Later)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {custModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="elevation-3 w-full max-w-[440px] rounded-[4px] p-4 sm:p-6">
            <h2 className="text-[18px] font-semibold text-[#0F172A] mb-3">
              {t.customers.addCustomer}
            </h2>
            {newCustError && (
              <div className="mb-3 p-2.5 rounded-[4px] bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-medium">
                {newCustError}
              </div>
            )}
            <form onSubmit={handleQuickAddCustomer} className="space-y-3">
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.customers.name}</label>
                <input
                  type="text"
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.customers.phone}</label>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value.replace(/\D/g, ""))}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.customers.state}</label>
                <select
                  value={newCustState}
                  onChange={(e) => setNewCustState(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} — {getStateName(s.code)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.customers.gstin}</label>
                <input
                  type="text"
                  maxLength={15}
                  value={newCustGstin}
                  onChange={(e) => setNewCustGstin(e.target.value.toUpperCase())}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCustModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-[4px] border border-[#CBD5E1] bg-white font-medium"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold"
                >
                  {t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PDF Preview Modal (Level 3 elevation) */}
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
                  className="min-h-[44px] px-3.5 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold inline-flex items-center text-[13px]"
                >
                  {t.invoices.downloadPdf}
                </a>
                <button
                  type="button"
                  onClick={() => setPdfPreviewUrl(null)}
                  className="min-h-[44px] px-3.5 rounded-[4px] border border-[#CBD5E1] bg-white text-[#0F172A] font-medium text-[13px]"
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
    </AppShell>
  );
}
