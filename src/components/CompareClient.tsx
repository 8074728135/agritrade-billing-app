"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import { RefreshCw, AlertTriangle, CheckCircle2, Info, Search, Save } from "lucide-react";
import { AppShell, type SellerSummary } from "@/components/AppShell";
import { ProductThumbnail } from "@/components/ProductThumbnail";
import { getDictionary, getLocalizedProductName, interpolate, type AppLanguage } from "@/i18n";
import { formatPaise, parseRupeesToPaise } from "@/lib/money";
import { unitLabel, type UnitCode } from "@/lib/units";

interface ComparisonListing {
  id: string;
  marketplace: string;
  listingTitle: string;
  packSize: string;
  unit: string;
  pricePaise: number | null;
  pricePerBaseUnitPaise: number | null;
  inStock: boolean;
  isBrandedPack: boolean;
  looseVsBrandedWarning: boolean;
  link: string;
  source: string;
  fetchedAt: string;
  isStale: boolean;
  ageLabel: string;
  diffPaise: number | null;
  matchId: string | null;
  matchConfidence: number;
  confirmedBySeller: boolean;
}

interface ComparisonProductRow {
  productId: string;
  sku: string;
  nameEn: string;
  nameTa: string;
  nameTe: string;
  nameHi: string;
  category: string;
  imageUrl?: string | null;
  unit: UnitCode;
  isLoose: boolean;
  sellerPricePaise: number | null;
  sellerNormalizedPerUnitPaise: number | null;
  normalizedLabel: "kg" | "L" | "pc";
  listings: ComparisonListing[];
}

function paiseToRupeeString(paise: number | null): string {
  if (paise === null || paise === undefined) return "";
  return `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;
}

export function CompareClient({ seller }: { seller: SellerSummary }) {
  const [lang, setLang] = useState<AppLanguage>(seller.preferredLanguage);
  const [items, setItems] = useState<ComparisonProductRow[]>([]);
  const [providerStatus, setProviderStatus] = useState<"ok" | "disabled" | "error">("ok");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingProductId, setSavingProductId] = useState<string | null>(null);
  const [priceEdits, setPriceEdits] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [message, setMessage] = useState<{ type: "success" | "warn"; text: string } | null>(null);

  const t = getDictionary(lang);

  const syncPriceInputs = useCallback((rows: ComparisonProductRow[]) => {
    setPriceEdits((prev) => {
      const next: Record<string, string> = { ...prev };
      for (const r of rows) {
        next[r.productId] = paiseToRupeeString(r.sellerPricePaise);
      }
      return next;
    });
  }, []);

  const loadComparison = useCallback(async () => {
    try {
      const res = await fetch("/api/compare", { cache: "no-store" });
      const data = await res.json();
      setProviderStatus(data.providerStatus ?? "ok");
      const rows = (data.items ?? []) as ComparisonProductRow[];
      setItems(rows);
      syncPriceInputs(rows);
      if (data.error) setMessage({ type: "warn", text: data.error });
    } catch {
      setProviderStatus("error");
      setMessage({ type: "warn", text: t.compare.providerError });
    } finally {
      setLoading(false);
    }
  }, [syncPriceInputs, t.compare.providerError]);

  useEffect(() => {
    let active = true;
    fetch("/api/compare", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setProviderStatus(data.providerStatus ?? "ok");
        const rows = (data.items ?? []) as ComparisonProductRow[];
        setItems(rows);
        syncPriceInputs(rows);
        if (data.error) setMessage({ type: "warn", text: data.error });
      })
      .catch(() => {
        if (!active) return;
        setProviderStatus("error");
        setMessage({ type: "warn", text: t.compare.providerError });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [syncPriceInputs, t.compare.providerError]);

  async function handleUpdateMarketPrices() {
    setRefreshing(true);
    setMessage(null);
    try {
      const res = await fetch("/api/compare", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "warn", text: data.error || t.compare.providerError });
      } else {
        await loadComparison();
        setMessage({
          type: "success",
          text: `Updated Amazon Fresh, Blinkit & BigBasket prices for your ${items.length} store products.`,
        });
      }
    } catch {
      setMessage({ type: "warn", text: t.compare.providerError });
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSaveMyPrice(row: ComparisonProductRow, overridePaise?: number) {
    setMessage(null);
    let targetPaise: number;
    try {
      targetPaise =
        typeof overridePaise === "number"
          ? overridePaise
          : parseRupeesToPaise(priceEdits[row.productId] ?? "");
    } catch (err) {
      setMessage({
        type: "warn",
        text: err instanceof Error ? err.message : "Enter a valid price.",
      });
      return;
    }

    setSavingProductId(row.productId);
    try {
      const res = await fetch("/api/prices/today", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prices: [
            {
              productId: row.productId,
              sellingPricePaise: targetPaise,
              source: "MANUAL",
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "warn", text: data.error || t.common.error });
        return;
      }
      await loadComparison();
      setMessage({
        type: "success",
        text: `Updated your price for ${getLocalizedProductName(row, lang)} to ${formatPaise(targetPaise)}/${unitLabel(row.unit)}.`,
      });
    } finally {
      setSavingProductId(null);
    }
  }

  async function handleConfirmMatch(matchId: string) {
    const res = await fetch("/api/compare", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matchId, confirmed: true }),
    });
    if (res.ok) {
      await loadComparison();
    }
  }

  const categories = useMemo(
    () => ["ALL", ...Array.from(new Set(items.map((it) => it.category)))],
    [items],
  );

  // Strictly displays ONLY products that exist in this store's website catalog
  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (categoryFilter !== "ALL" && it.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        it.nameEn.toLowerCase().includes(q) ||
        it.nameTa.toLowerCase().includes(q) ||
        it.nameTe.toLowerCase().includes(q) ||
        it.nameHi.toLowerCase().includes(q) ||
        it.sku.toLowerCase().includes(q)
      );
    });
  }, [items, search, categoryFilter]);

  return (
    <AppShell seller={seller} onLanguageChanged={setLang}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[22px] md:text-[24px] leading-8 font-semibold text-[#0F172A]">
              {t.compare.title}
            </h1>
            <p className="text-[13px] text-[#475569] mt-0.5">
              Compare your store items ({items.length} active website products) against Amazon Fresh, Blinkit &amp; BigBasket and adjust your prices inline.
            </p>
          </div>
          <button
            type="button"
            onClick={handleUpdateMarketPrices}
            disabled={refreshing}
            className="min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold inline-flex items-center gap-2 shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            <span>{refreshing ? "Updating Market Prices..." : "Update Market Prices"}</span>
          </button>
        </div>

        {/* Search & Category Filter */}
        <div className="elevation-1 p-3 sm:p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter your store products by name or SKU..."
              aria-label="Filter your store products"
              className="w-full min-h-[44px] pl-9 pr-3 rounded-[4px] border border-[#CBD5E1] bg-white"
            />
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[40px] px-3 rounded-[8px] text-[13px] font-medium whitespace-nowrap border ${
                  categoryFilter === cat
                    ? "bg-[#047857] text-white border-[#047857]"
                    : "bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F1F5F9]"
                }`}
              >
                {cat === "ALL" ? t.catalogue.allCategories : cat}
              </button>
            ))}
          </div>
        </div>

        {(providerStatus !== "ok" || message) && (
          <div
            role="status"
            className={`p-3 rounded-[4px] text-[13px] font-medium flex items-center gap-2 ${
              message?.type === "success"
                ? "bg-[#ECFDF5] text-[#047857]"
                : "bg-[#FFFBEB] text-[#92400E]"
            }`}
          >
            {message?.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{message?.text ?? t.compare.providerError}</span>
          </div>
        )}

        {loading ? (
          <div className="elevation-1 p-6 text-center text-[#475569]">{t.common.loading}</div>
        ) : filteredItems.length === 0 ? (
          <div className="elevation-1 p-6 text-center space-y-3">
            <p className="text-[14px] text-[#475569]">
              No matching products in your store catalog. Click &ldquo;Update Market Prices&rdquo; after adding products in Catalogue.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredItems.map((row) => {
              const validMarketPrices = row.listings
                .map((l) => l.pricePerBaseUnitPaise)
                .filter((p): p is number => typeof p === "number" && p > 0);
              const lowestMarketPaise =
                validMarketPrices.length > 0 ? Math.min(...validMarketPrices) : null;

              return (
                <div key={row.productId} className="elevation-1 p-4 space-y-3">
                  {/* Product Header + Inline Store Price Editor */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <ProductThumbnail
                        name={getLocalizedProductName(row, lang)}
                        category={row.category}
                        imageUrl={row.imageUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-[16px] text-[#0F172A] truncate">
                          {getLocalizedProductName(row, lang)}
                        </div>
                        <div className="text-[12px] text-[#475569] font-mono-num">
                          {row.sku} • {row.category} • {row.isLoose ? "Loose" : "Packaged"}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 justify-between md:justify-end">
                      <div className="flex items-center">
                        <span className="min-h-[44px] px-2.5 inline-flex items-center bg-[#F1F5F9] border border-r-0 border-[#CBD5E1] rounded-l-[4px] font-mono-num font-semibold text-[#0F172A] text-[13px]">
                          ₹
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Modify store price for ${row.nameEn}`}
                          value={priceEdits[row.productId] ?? ""}
                          onChange={(e) =>
                            setPriceEdits((prev) => ({ ...prev, [row.productId]: e.target.value }))
                          }
                          placeholder="0.00"
                          className="w-24 min-h-[44px] px-2.5 border border-[#CBD5E1] bg-white font-mono-num text-right text-[14px] text-[#0F172A]"
                        />
                        <span className="min-h-[44px] px-2 inline-flex items-center bg-[#F8FAFC] border border-l-0 border-[#CBD5E1] rounded-r-[4px] text-[12px] text-[#475569]">
                          /{unitLabel(row.unit)}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={savingProductId === row.productId}
                        onClick={() => void handleSaveMyPrice(row)}
                        className="min-h-[44px] px-3.5 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>
                          {savingProductId === row.productId ? "Saving..." : "Save Price"}
                        </span>
                      </button>
                      {lowestMarketPaise !== null && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextVal = Math.max(100, lowestMarketPaise - 100);
                            setPriceEdits((prev) => ({
                              ...prev,
                              [row.productId]: paiseToRupeeString(nextVal),
                            }));
                          }}
                          className="min-h-[44px] px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[12px] font-medium text-[#047857]"
                        >
                          Beat Lowest ({formatPaise(Math.max(100, lowestMarketPaise - 100))})
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Marketplace Comparison Rows (Amazon Fresh, Blinkit, BigBasket) */}
                  {row.listings.length === 0 ? (
                    <div className="p-3 rounded-[4px] bg-[#F8FAFC] border border-[#E2E8F0] text-[13px] text-[#475569]">
                      No cached marketplace prices for this item yet. Click &ldquo;Update Market Prices&rdquo; above to fetch Amazon Fresh, Blinkit &amp; BigBasket comparisons.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {row.listings.map((l) => {
                        const isCheaper = l.diffPaise !== null && l.diffPaise < 0;
                        const isCostlier = l.diffPaise !== null && l.diffPaise > 0;
                        const diffLabel =
                          l.diffPaise === null
                            ? null
                            : `${l.diffPaise > 0 ? "+" : ""}${formatPaise(l.diffPaise)}/${row.normalizedLabel}`;

                        return (
                          <div
                            key={l.id}
                            className="p-3 rounded-[4px] bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col md:flex-row md:items-center justify-between gap-3"
                          >
                            <div className="space-y-1.5 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center h-6 px-2.5 rounded-[8px] bg-[#F1F5F9] border-l-[3px] border-l-[#94A3B8] text-[12px] font-semibold text-[#0F172A]">
                                  {l.marketplace}
                                </span>
                                <span className="text-[13px] font-medium text-[#0F172A]">
                                  {l.listingTitle}
                                </span>
                                <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-[8px] bg-white border border-[#E2E8F0] text-[#475569]">
                                  Pack: {l.packSize}
                                </span>
                                {l.isStale ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-[8px] bg-[#FFFBEB] text-[#92400E] text-[11px] font-semibold">
                                    {interpolate(t.compare.stale, { age: l.ageLabel })}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-[#475569]">
                                    {interpolate(t.compare.stale, { age: l.ageLabel })}
                                  </span>
                                )}
                              </div>

                              {l.looseVsBrandedWarning && (
                                <div className="text-[12px] text-[#92400E] bg-[#FFFBEB] px-2 py-1 rounded-[4px] inline-flex items-center gap-1.5">
                                  <Info className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {interpolate(t.compare.looseWarning, { pack: l.packSize })}
                                  </span>
                                </div>
                              )}

                              {l.matchId && !l.confirmedBySeller && (
                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  <span className="text-[11px] text-[#475569]">
                                    {t.compare.needsConfirm} ({l.matchConfidence}% confidence)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmMatch(l.matchId!)}
                                    className="min-h-[36px] px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[12px] font-semibold text-[#047857] inline-flex items-center gap-1"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    {t.compare.confirmMatch}
                                  </button>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-3 shrink-0 justify-between md:justify-end">
                              {!l.inStock ? (
                                <span className="px-2.5 py-1 rounded-[8px] bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-semibold">
                                  {t.compare.outOfStock}
                                </span>
                              ) : l.pricePerBaseUnitPaise === null || l.pricePaise === null ? (
                                <span className="px-2.5 py-1 rounded-[8px] bg-[#FFFBEB] text-[#92400E] text-[12px] font-semibold">
                                  {t.compare.missingPrice}
                                </span>
                              ) : (
                                <>
                                  <div className="text-right">
                                    <div className="font-mono-num text-[15px] font-semibold text-[#0F172A]">
                                      {formatPaise(l.pricePerBaseUnitPaise)}/{row.normalizedLabel}
                                    </div>
                                    <div className="font-mono-num text-[11px] text-[#475569]">
                                      Pack: {formatPaise(l.pricePaise)} ({l.packSize})
                                    </div>
                                  </div>
                                  {diffLabel && (
                                    <span
                                      className={`px-2.5 py-1 rounded-[8px] font-mono-num text-[12px] font-semibold ${
                                        isCheaper
                                          ? "bg-[#ECFDF5] text-[#047857]"
                                          : isCostlier
                                            ? "bg-[#FEF2F2] text-[#B91C1C]"
                                            : "bg-[#F1F5F9] text-[#475569]"
                                      }`}
                                    >
                                      {diffLabel}
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <p className="text-[12px] text-[#475569] pt-2 border-t border-[#E2E8F0]">
                    {t.compare.disclaimer}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
