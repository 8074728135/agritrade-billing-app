"use client";

import React, { useEffect, useState, useCallback } from "react";
import { AlertTriangle, PlusCircle } from "lucide-react";
import { AppShell, type SellerSummary } from "@/components/AppShell";
import { getDictionary, getLocalizedProductName, type AppLanguage } from "@/i18n";
import { formatBaseStock, type UnitCode } from "@/lib/units";
import { useStoreRealtimeListener } from "@/lib/use-realtime";

interface StockRow {
  productId: string;
  sku: string;
  nameEn: string;
  nameTa: string;
  nameTe: string;
  nameHi: string;
  category: string;
  unit: UnitCode;
  currentBaseUnits: number;
  lowStockThresholdBase: number;
  isLowStock: boolean;
}

interface MovementRow {
  id: string;
  changeBaseUnits: number;
  reason: string;
  reference: string | null;
  createdAt: string;
  product: {
    nameEn: string;
    nameTa: string;
    nameTe: string;
    nameHi: string;
    unit: UnitCode;
    sku: string;
  };
}

export function StockClient({ seller }: { seller: SellerSummary }) {
  const [lang, setLang] = useState<AppLanguage>(seller.preferredLanguage);
  const [stockRows, setStockRows] = useState<StockRow[]>([]);
  const [lowStockRows, setLowStockRows] = useState<StockRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [productId, setProductId] = useState("");
  const [reason, setReason] = useState<"PURCHASE" | "WASTAGE" | "ADJUSTMENT">("PURCHASE");
  const [direction, setDirection] = useState<"IN" | "OUT">("IN");
  const [quantityText, setQuantityText] = useState("");
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);

  const t = getDictionary(lang);

  const loadStock = useCallback(async () => {
    try {
      const res = await fetch("/api/stock");
      if (res.ok) {
        const data = (await res.json()) as {
          stockRows: StockRow[];
          lowStockRows: StockRow[];
          recentMovements: MovementRow[];
        };
        setStockRows(data.stockRows);
        setLowStockRows(data.lowStockRows);
        setMovements(data.recentMovements);
        if (data.stockRows.length > 0 && !productId) {
          setProductId(data.stockRows[0].productId);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    void loadStock();
  }, [loadStock]);

  useStoreRealtimeListener(
    useCallback(
      (ev) => {
        if (ev.type === "stock:updated" || ev.type === "product:updated") {
          void loadStock();
        }
      },
      [loadStock],
    ),
  );

  async function handleAddMovement(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          reason,
          direction,
          quantityText,
          reference,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.error);
        return;
      }
      setQuantityText("");
      setReference("");
      await loadStock();
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell seller={seller} onLanguageChanged={setLang}>
      <div className="space-y-4">
        <h1 className="text-[22px] md:text-[24px] leading-8 font-semibold text-[#0F172A]">
          {t.stock.title}
        </h1>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Record Stock Movement Form */}
          <div className="lg:col-span-4 elevation-1 p-4 space-y-3">
            <h2 className="text-[16px] font-semibold flex items-center gap-2">
              <PlusCircle className="w-4 h-4 text-[#047857]" />
              {t.stock.recordMovement}
            </h2>
            {error && (
              <div role="alert" className="p-2.5 rounded-[4px] bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-medium">
                {error}
              </div>
            )}
            <form onSubmit={handleAddMovement} className="space-y-3">
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.stock.product}</label>
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                >
                  {stockRows.map((r) => (
                    <option key={r.productId} value={r.productId}>
                      {getLocalizedProductName(r, lang)} ({r.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.stock.reason}</label>
                <select
                  value={reason}
                  onChange={(e) =>
                    setReason(e.target.value as "PURCHASE" | "WASTAGE" | "ADJUSTMENT")
                  }
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                >
                  <option value="PURCHASE">{t.stock.purchase}</option>
                  <option value="WASTAGE">{t.stock.wastage}</option>
                  <option value="ADJUSTMENT">{t.stock.adjustment}</option>
                </select>
              </div>
              {reason === "ADJUSTMENT" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setDirection("IN")}
                    className={`flex-1 min-h-[44px] rounded-[4px] border font-medium text-[13px] ${
                      direction === "IN"
                        ? "bg-[#ECFDF5] border-[#047857] text-[#047857]"
                        : "bg-white border-[#CBD5E1]"
                    }`}
                  >
                    + Add
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirection("OUT")}
                    className={`flex-1 min-h-[44px] rounded-[4px] border font-medium text-[13px] ${
                      direction === "OUT"
                        ? "bg-[#FEF2F2] border-[#B91C1C] text-[#B91C1C]"
                        : "bg-white border-[#CBD5E1]"
                    }`}
                  >
                    - Deduct
                  </button>
                </div>
              )}
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.stock.quantity}</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={quantityText}
                  onChange={(e) => setQuantityText(e.target.value)}
                  placeholder="e.g. 10 or 2.5"
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">{t.stock.reference}</label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                />
              </div>
              <button
                type="submit"
                disabled={saving || !productId}
                className="w-full min-h-[44px] rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold"
              >
                {saving ? t.common.loading : t.stock.saveMovement}
              </button>
            </form>

            {/* Low Stock Alerts */}
            <div className="pt-3 border-t border-[#E2E8F0]">
              <h3 className="text-[14px] font-semibold text-[#0F172A] mb-2 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-[#92400E]" />
                {t.stock.lowStockList} ({lowStockRows.length})
              </h3>
              {lowStockRows.length === 0 ? (
                <p className="text-[12px] text-[#047857]">{t.stock.healthyStock}</p>
              ) : (
                <ul className="space-y-1.5">
                  {lowStockRows.map((row) => (
                    <li
                      key={row.productId}
                      className="p-2 rounded-[4px] bg-[#FFFBEB] text-[#92400E] text-[12px] flex justify-between gap-2"
                    >
                      <span className="font-medium truncate">
                        {getLocalizedProductName(row, lang)}
                      </span>
                      <span className="font-mono-num font-semibold shrink-0">
                        {formatBaseStock(row.currentBaseUnits, row.unit)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Current Stock Table + Recent Movements */}
          <div className="lg:col-span-8 space-y-4">
            <div className="elevation-1 overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#E2E8F0] font-semibold text-[15px]">
                {t.stock.currentStock}
              </div>
              {loading ? (
                <div className="p-6 text-center text-[#475569]">{t.common.loading}</div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[12px] font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3">{t.stock.product}</th>
                      <th className="py-2.5 px-3 text-right">{t.stock.currentStock}</th>
                      <th className="py-2.5 px-3 text-right">Threshold</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-[13px]">
                    {stockRows.map((r, idx) => (
                      <tr
                        key={r.productId}
                        className={`data-row ${idx % 2 === 1 ? "bg-[#F8FAFC]" : "bg-white"}`}
                      >
                        <td className="py-2 px-3 font-mono-num text-[11px] font-semibold text-[#475569]">
                          {r.sku}
                        </td>
                        <td className="py-2 px-3 font-medium">
                          {getLocalizedProductName(r, lang)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num font-semibold">
                          <span
                            className={`px-2 py-0.5 rounded-[8px] ${
                              r.isLowStock
                                ? "bg-[#FFFBEB] text-[#92400E]"
                                : "bg-[#ECFDF5] text-[#047857]"
                            }`}
                          >
                            {formatBaseStock(r.currentBaseUnits, r.unit)}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num text-[#475569]">
                          {formatBaseStock(r.lowStockThresholdBase, r.unit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="elevation-1 overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#E2E8F0] font-semibold text-[15px]">
                {t.stock.recentMovements}
              </div>
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[12px] font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">Time</th>
                    <th className="py-2.5 px-3">{t.stock.product}</th>
                    <th className="py-2.5 px-3">{t.stock.reason}</th>
                    <th className="py-2.5 px-3 text-right">Change</th>
                    <th className="py-2.5 px-3">{t.stock.reference}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-[12px]">
                  {movements.map((m, idx) => (
                    <tr
                      key={m.id}
                      className={`data-row ${idx % 2 === 1 ? "bg-[#F8FAFC]" : "bg-white"}`}
                    >
                      <td className="py-2 px-3 font-mono-num text-[#475569]">
                        {m.createdAt.slice(0, 16).replace("T", " ")}
                      </td>
                      <td className="py-2 px-3 font-medium">
                        {getLocalizedProductName(m.product, lang)}
                      </td>
                      <td className="py-2 px-3 text-[#475569]">{m.reason}</td>
                      <td
                        className={`py-2 px-3 text-right font-mono-num font-semibold ${
                          m.changeBaseUnits >= 0 ? "text-[#047857]" : "text-[#B91C1C]"
                        }`}
                      >
                        {m.changeBaseUnits >= 0 ? "+" : ""}
                        {formatBaseStock(m.changeBaseUnits, m.product.unit)}
                      </td>
                      <td className="py-2 px-3 text-[#475569]">{m.reference ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
