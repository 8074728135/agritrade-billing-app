"use client";

import React, { useEffect, useState, useCallback } from "react";
import { UserPlus, IndianRupee } from "lucide-react";
import { AppShell, type SellerSummary } from "@/components/AppShell";
import { getDictionary, type AppLanguage } from "@/i18n";
import { formatPaise, parseRupeesToPaise } from "@/lib/money";
import { INDIAN_STATES, getStateName, validateGstin } from "@/lib/states";
import { useStoreRealtimeListener } from "@/lib/use-realtime";

interface CustomerLedgerRow {
  id: string;
  name: string;
  phone: string;
  gstin: string | null;
  stateCode: string;
  address: string;
  invoiceCount: number;
  totalInvoicedPaise: number;
  totalPaidPaise: number;
  outstandingPaise: number;
}

export function CustomersClient({ seller }: { seller: SellerSummary }) {
  const [lang, setLang] = useState<AppLanguage>(seller.preferredLanguage);
  const [customers, setCustomers] = useState<CustomerLedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add Customer Modal
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [gstin, setGstin] = useState("");
  const [stateCode, setStateCode] = useState(seller.stateCode);
  const [address, setAddress] = useState("");

  // Record Payment Modal
  const [payCustomer, setPayCustomer] = useState<CustomerLedgerRow | null>(null);
  const [payAmountRupees, setPayAmountRupees] = useState("");
  const [payMethod, setPayMethod] = useState<"CASH" | "UPI" | "CREDIT">("CASH");
  const [payRef, setPayRef] = useState("");

  const t = getDictionary(lang);

  const loadCustomers = useCallback(async () => {
    try {
      const res = await fetch("/api/customers");
      if (res.ok) {
        const data = (await res.json()) as { customers: CustomerLedgerRow[] };
        setCustomers(data.customers);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  useStoreRealtimeListener(
    useCallback(
      (ev) => {
        if (
          ev.type === "invoice:created" ||
          ev.type === "invoice:cancelled" ||
          ev.type === "order:placed" ||
          ev.type === "payment:recorded"
        ) {
          void loadCustomers();
        }
      },
      [loadCustomers],
    ),
  );

  async function handleAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const check = validateGstin(gstin);
    if (!check.valid) {
      setError(check.error ?? "Invalid GSTIN");
      return;
    }

    const res = await fetch("/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, phone, gstin, stateCode, address }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || t.common.error);
      return;
    }
    setAddOpen(false);
    setName("");
    setPhone("");
    setGstin("");
    setAddress("");
    await loadCustomers();
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payCustomer) return;
    setError(null);
    try {
      const amountPaise = parseRupeesToPaise(payAmountRupees);
      const res = await fetch(`/api/customers/${payCustomer.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountPaise,
          method: payMethod,
          reference: payRef,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.error);
        return;
      }
      setPayCustomer(null);
      setPayAmountRupees("");
      setPayRef("");
      await loadCustomers();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    }
  }

  return (
    <AppShell seller={seller} onLanguageChanged={setLang}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[22px] md:text-[24px] leading-8 font-semibold text-[#0F172A]">
            {t.customers.title}
          </h1>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setAddOpen(true);
            }}
            className="min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold inline-flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4" />
            {t.customers.addCustomer}
          </button>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-[4px] bg-[#FEF2F2] text-[#B91C1C] text-[13px] font-medium">
            {error}
          </div>
        )}

        <div className="elevation-1 overflow-x-auto">
          {loading ? (
            <div className="p-6 text-center text-[#475569]">{t.common.loading}</div>
          ) : customers.length === 0 ? (
            <div className="p-6 text-center text-[#475569]">{t.customers.noCustomers}</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[12px] font-semibold text-[#0F172A]">
                <tr>
                  <th className="py-3 px-3">{t.customers.name}</th>
                  <th className="py-3 px-3">{t.customers.phone}</th>
                  <th className="py-3 px-3">{t.customers.state}</th>
                  <th className="py-3 px-3 text-right">{t.customers.invoiced}</th>
                  <th className="py-3 px-3 text-right">{t.customers.paid}</th>
                  <th className="py-3 px-3 text-right">{t.customers.outstanding}</th>
                  <th className="py-3 px-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[13px]">
                {customers.map((c, idx) => (
                  <tr
                    key={c.id}
                    className={`data-row ${idx % 2 === 1 ? "bg-[#F8FAFC]" : "bg-white"}`}
                  >
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-[#0F172A]">{c.name}</div>
                      {c.gstin && (
                        <div className="text-[11px] font-mono-num text-[#475569]">
                          {c.gstin}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-[#475569]">{c.phone}</td>
                    <td className="py-2.5 px-3 text-[#475569]">{getStateName(c.stateCode)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">
                      {formatPaise(c.totalInvoicedPaise)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-[#047857]">
                      {formatPaise(c.totalPaidPaise)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-[8px] ${
                          c.outstandingPaise > 0
                            ? "bg-[#FEF2F2] text-[#B91C1C]"
                            : "bg-[#ECFDF5] text-[#047857]"
                        }`}
                      >
                        {formatPaise(c.outstandingPaise)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setPayCustomer(c);
                          setPayAmountRupees(
                            c.outstandingPaise > 0
                              ? (c.outstandingPaise / 100).toFixed(2)
                              : "",
                          );
                        }}
                        className="min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#0F172A] font-medium inline-flex items-center gap-1 text-[12px]"
                      >
                        <IndianRupee className="w-3.5 h-3.5" />
                        {t.customers.recordPayment}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Add Customer Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="elevation-3 w-full max-w-[460px] rounded-[4px] p-4 sm:p-6">
            <h2 className="text-[18px] font-semibold mb-3">{t.customers.addCustomer}</h2>
            <form onSubmit={handleAddCustomer} className="space-y-3">
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.customers.name}</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.customers.phone}</label>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.customers.state}</label>
                <select
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.customers.gstin}</label>
                <input
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.customers.address}</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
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

      {/* Record Payment Modal */}
      {payCustomer && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="elevation-3 w-full max-w-[440px] rounded-[4px] p-4 sm:p-6">
            <h2 className="text-[18px] font-semibold mb-1">{t.customers.recordPayment}</h2>
            <p className="text-[13px] text-[#475569] mb-4">{payCustomer.name}</p>
            <form onSubmit={handleRecordPayment} className="space-y-3">
              <div>
                <label className="block text-[12px] font-medium mb-1">
                  {t.customers.paymentAmount}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={payAmountRupees}
                  onChange={(e) => setPayAmountRupees(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num text-right"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">
                  {t.customers.paymentMethod}
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as "CASH" | "UPI" | "CREDIT")}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                >
                  <option value="CASH">{t.customers.cash}</option>
                  <option value="UPI">{t.customers.upi}</option>
                  <option value="CREDIT">{t.customers.credit}</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">
                  {t.customers.reference}
                </label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayCustomer(null)}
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
    </AppShell>
  );
}
