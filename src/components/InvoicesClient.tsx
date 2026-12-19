"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Search, FileText, Share2, Printer, Ban, CheckCircle2, XCircle } from "lucide-react";
import { AppShell, type SellerSummary } from "@/components/AppShell";
import { getDictionary, type AppLanguage } from "@/i18n";
import { formatPaise } from "@/lib/money";
import { useStoreRealtimeListener } from "@/lib/use-realtime";

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  documentType: "TAX_INVOICE" | "BILL_OF_SUPPLY";
  grandTotalPaise: number;
  paymentStatus: "PAID" | "UNPAID" | "PARTIAL" | "CANCELLED";
  upiClaimStatus?: "NONE" | "PENDING_OWNER_CONFIRMATION" | "CONFIRMED" | "REJECTED";
  customerUpiId?: string | null;
  upiApp?: string | null;
  upiReference?: string | null;
  cancellationReason: string | null;
  notes: string | null;
  issuedAt: string;
  customer: { id: string; name: string; phone: string } | null;
}

export function InvoicesClient({ seller }: { seller: SellerSummary }) {
  const [lang, setLang] = useState<AppLanguage>(seller.preferredLanguage);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<InvoiceRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const t = getDictionary(lang);

  const loadInvoices = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      const res = await fetch(`/api/invoices?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as { invoices: InvoiceRow[] };
        setInvoices(data.invoices);
      }
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, fromDate, toDate]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  useStoreRealtimeListener(
    useCallback(
      (ev) => {
        if (
          ev.type === "invoice:created" ||
          ev.type === "invoice:cancelled" ||
          ev.type === "order:placed" ||
          ev.type === "payment:recorded"
        ) {
          void loadInvoices();
        }
      },
      [loadInvoices],
    ),
  );

  async function openSignedPdf(invoiceId: string) {
    setError(null);
    const res = await fetch(`/api/invoices/${invoiceId}/sign`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || t.common.error);
      return;
    }
    setPdfPreviewUrl(data.url);
  }

  async function handleConfirmCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    setError(null);
    const res = await fetch(`/api/invoices/${cancelTarget.id}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: cancelReason }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || t.common.error);
      return;
    }
    setCancelTarget(null);
    setCancelReason("");
    await loadInvoices();
  }

  async function handleUpiReview(inv: InvoiceRow, action: "CONFIRM" | "REJECT") {
    setError(null);
    setActionNotice(null);
    setConfirmingId(inv.id);
    try {
      const res = await fetch(`/api/invoices/${inv.id}/confirm-upi`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.error);
        return;
      }
      setActionNotice(
        action === "CONFIRM"
          ? `Payment confirmed for ${inv.invoiceNumber} — marked PAID.`
          : `UPI claim rejected for ${inv.invoiceNumber}.`,
      );
      await loadInvoices();
    } catch {
      setError(t.common.error);
    } finally {
      setConfirmingId(null);
    }
  }

  function whatsAppUrl(inv: InvoiceRow): string {
    const msg = `Invoice ${inv.invoiceNumber} from ${seller.businessName}\nAmount: ${formatPaise(inv.grandTotalPaise)}\nUPI: ${seller.upiId}`;
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }

  return (
    <AppShell seller={seller} onLanguageChanged={setLang}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-[22px] md:text-[24px] leading-8 font-semibold text-[#0F172A]">
            {t.invoices.title}
          </h1>
          <span className="text-[12px] text-[#475569]">{t.common.deleteDisabled}</span>
        </div>

        {/* Filters */}
        <div className="elevation-1 p-3 sm:p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="relative sm:col-span-2">
              <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.invoices.searchPlaceholder}
                className="w-full min-h-[44px] pl-9 pr-3 rounded-[4px] border border-[#CBD5E1]"
              />
            </div>
            <div>
              <label className="sr-only" htmlFor="inv-from">{t.invoices.fromDate}</label>
              <input
                id="inv-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
              />
            </div>
            <div>
              <label className="sr-only" htmlFor="inv-to">{t.invoices.toDate}</label>
              <input
                id="inv-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "ALL", label: t.invoices.all },
                { id: "PAID", label: t.invoices.paid },
                { id: "UNPAID", label: t.invoices.unpaid },
                { id: "CANCELLED", label: t.invoices.cancelled },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={`min-h-[44px] px-3.5 rounded-[8px] text-[13px] font-medium border ${
                  statusFilter === s.id
                    ? "bg-[#047857] text-white border-[#047857]"
                    : "bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F1F5F9]"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-[4px] bg-[#FEF2F2] text-[#B91C1C] text-[13px] font-medium">
            {error}
          </div>
        )}

        {actionNotice && (
          <div role="status" className="p-3 rounded-[4px] bg-[#ECFDF5] text-[#047857] text-[13px] font-medium">
            {actionNotice}
          </div>
        )}

        <div className="elevation-1 overflow-x-auto">
          {loading ? (
            <div className="p-6 text-center text-[#475569]">{t.common.loading}</div>
          ) : invoices.length === 0 ? (
            <div className="p-6 text-center text-[#475569]">{t.invoices.noInvoices}</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[12px] font-semibold">
                <tr>
                  <th className="py-3 px-3">Invoice #</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Customer</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-right">Amount</th>
                  <th className="py-3 px-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[13px]">
                {invoices.map((inv, idx) => (
                  <tr
                    key={inv.id}
                    className={`data-row ${idx % 2 === 1 ? "bg-[#F8FAFC]" : "bg-white"}`}
                  >
                    <td className="py-2.5 px-3 font-mono-num font-semibold text-[#0F172A]">
                      {inv.invoiceNumber}
                      <div className="text-[11px] font-normal text-[#475569]">
                        {inv.documentType === "BILL_OF_SUPPLY"
                          ? t.billing.billOfSupply
                          : t.billing.taxInvoice}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-[#475569]">
                      {inv.issuedAt.slice(0, 10)}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#0F172A]">
                        {inv.customer ? inv.customer.name : t.invoices.walkIn}
                      </div>
                      {inv.notes && (
                        <div className="text-[11px] text-[#047857] font-medium">
                          {inv.notes}
                        </div>
                      )}
                      {inv.upiClaimStatus === "PENDING_OWNER_CONFIRMATION" &&
                        inv.paymentStatus !== "PAID" && (
                          <div className="text-[11px] text-[#92400E] bg-[#FFFBEB] px-2 py-0.5 rounded-[4px] inline-block mt-0.5 font-mono-num">
                            UPI Pending: {inv.upiApp} • {inv.customerUpiId}
                            {inv.upiReference ? ` • Ref: ${inv.upiReference}` : ""}
                          </div>
                        )}
                      {inv.upiClaimStatus === "REJECTED" && inv.paymentStatus !== "PAID" && (
                        <div className="text-[11px] text-[#B91C1C] bg-[#FEF2F2] px-2 py-0.5 rounded-[4px] inline-block mt-0.5">
                          Previous UPI claim rejected
                        </div>
                      )}
                      {inv.cancellationReason && (
                        <div className="text-[11px] text-[#B91C1C]">
                          Reason: {inv.cancellationReason}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-[8px] text-[11px] font-semibold ${
                          inv.paymentStatus === "PAID"
                            ? "bg-[#ECFDF5] text-[#047857]"
                            : inv.paymentStatus === "CANCELLED"
                              ? "bg-[#FEF2F2] text-[#B91C1C]"
                              : "bg-[#FFFBEB] text-[#92400E]"
                        }`}
                      >
                        {inv.paymentStatus}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                      {formatPaise(inv.grandTotalPaise)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                      {inv.paymentStatus !== "PAID" && inv.paymentStatus !== "CANCELLED" && (
                        <>
                          <button
                            type="button"
                            disabled={confirmingId === inv.id}
                            onClick={() => void handleUpiReview(inv, "CONFIRM")}
                            className="min-h-[44px] px-2.5 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white inline-flex items-center gap-1 text-[12px] font-semibold disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>
                              {inv.upiClaimStatus === "PENDING_OWNER_CONFIRMATION"
                                ? "Confirm Received"
                                : "Mark Paid"}
                            </span>
                          </button>
                          {inv.upiClaimStatus === "PENDING_OWNER_CONFIRMATION" && (
                            <button
                              type="button"
                              disabled={confirmingId === inv.id}
                              onClick={() => void handleUpiReview(inv, "REJECT")}
                              className="min-h-[44px] px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] inline-flex items-center gap-1 text-[12px] font-medium disabled:opacity-50"
                            >
                              <XCircle className="w-4 h-4" />
                              <span>Reject</span>
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => openSignedPdf(inv.id)}
                        className="min-h-[44px] px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] inline-flex items-center gap-1 text-[12px] font-medium"
                      >
                        <FileText className="w-4 h-4" />
                        <span>PDF</span>
                      </button>
                      <a
                        href={whatsAppUrl(inv)}
                        target="_blank"
                        rel="noreferrer"
                        className="min-h-[44px] px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] inline-flex items-center gap-1 text-[12px] font-medium"
                      >
                        <Share2 className="w-4 h-4" />
                        <span className="hidden sm:inline">WhatsApp</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="min-h-[44px] px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] inline-flex items-center gap-1 text-[12px] font-medium"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                      {inv.paymentStatus !== "CANCELLED" && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancelTarget(inv);
                            setCancelReason("");
                          }}
                          className="min-h-[44px] px-2.5 rounded-[4px] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2] inline-flex items-center gap-1 text-[12px] font-semibold"
                        >
                          <Ban className="w-4 h-4" />
                          <span>{t.common.cancel}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Cancel Invoice Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="elevation-3 w-full max-w-[440px] rounded-[4px] p-4 sm:p-6">
            <h2 className="text-[18px] font-semibold text-[#0F172A] mb-1">
              {t.invoices.cancelInvoice}
            </h2>
            <p className="text-[13px] font-mono-num text-[#475569] mb-3">
              {cancelTarget.invoiceNumber} — {formatPaise(cancelTarget.grandTotalPaise)}
            </p>
            <form onSubmit={handleConfirmCancel} className="space-y-3">
              <div>
                <label className="block text-[12px] font-medium mb-1">
                  {t.invoices.cancelReasonLabel}
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder={t.invoices.cancelReasonPlaceholder}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="min-h-[44px] px-4 rounded-[4px] border border-[#CBD5E1] bg-white font-medium"
                >
                  {t.common.close}
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-[4px] bg-[#B91C1C] text-white font-semibold"
                >
                  {t.invoices.confirmCancel}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Signed PDF Preview Modal */}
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
    </AppShell>
  );
}
