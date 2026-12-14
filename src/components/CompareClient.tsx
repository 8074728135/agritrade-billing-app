"use client";

import React, { useEffect, useState, useCallback } from "react";
import { RefreshCw, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { AppShell, type SellerSummary } from "@/components/AppShell";
import { getDictionary, getLocalizedProductName, interpolate, type AppLanguage } from "@/i18n";
import { formatPaise } from "@/lib/money";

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
  unit: string;
  isLoose: boolean;
  sellerPricePaise: number | null;
  sellerNormalizedPerUnitPaise: number | null;
  normalizedLabel: "kg" | "L" | "pc";
  listings: ComparisonListing[];
}

export function CompareClient({ seller }: { seller: SellerSummary }) {
  const [lang, setLang] = useState<AppLanguage>(seller.preferredLanguage);
  const [items, setItems] = useState<ComparisonProductRow[]>([]);
  const [providerStatus, setProviderStatus] = useState<"ok" | "disabled" | "error">("ok");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const t = getDictionary(lang);

  const loadComparison = useCallback(async () => {
    try {
      const res = await fetch("/api/compare");
      const data = await res.json();
      setProviderStatus(data.providerStatus ?? "ok");
      setItems(data.items ?? []);
      if (data.error) setMessage(data.error);
    } catch {
      setProviderStatus("error");
      setMessage(t.compare.providerError);
    } finally {
      setLoading(false);
    }
  }, [t.compare.providerError]);

  useEffect(() => {
    let active = true;
    fetch("/api/compare")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setProviderStatus(data.providerStatus ?? "ok");
        setItems(data.items ?? []);
        if (data.error) setMessage(data.error);
      })
      .catch(() => {
        if (!active) return;
        setProviderStatus("error");
        setMessage(t.compare.providerError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [t.compare.providerError]);

  async function handleRefresh() {
    setRefreshing(true);
    setMessage(null);
    try {
      const res = await fetch("/api/compare", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || t.compare.providerError);
      } else {
        await loadComparison();
      }
    } catch {
      setMessage(t.compare.providerError);
    } finally {
      setRefreshing(false);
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

  const comparedItems = items.filter((it) => it.listings.length > 0);

  return (
    <AppShell seller={seller} onLanguageChanged={setLang}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[22px] md:text-[24px] leading-8 font-semibold text-[#0F172A]">
              {t.compare.title}
            </h1>
            <p className="text-[13px] text-[#475569] mt-0.5">{t.compare.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            {refreshing ? t.compare.refreshing : t.compare.refresh}
          </button>
        </div>

        {(providerStatus !== "ok" || message) && (
          <div
            role="status"
            className="p-3 rounded-[4px] bg-[#FFFBEB] text-[#92400E] text-[13px] font-medium flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{message ?? t.compare.providerError}</span>
          </div>
        )}

        {loading ? (
          <div className="elevation-1 p-6 text-center text-[#475569]">{t.common.loading}</div>
        ) : comparedItems.length === 0 ? (
          <div className="elevation-1 p-6 text-center space-y-3">
            <p className="text-[14px] text-[#475569]">
              No cached marketplace listings yet. Click &ldquo;{t.compare.refresh}&rdquo; to load licensed catalog comparisons.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {comparedItems.map((row) => (
              <div key={row.productId} className="elevation-1 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
                  <div>
                    <div className="font-semibold text-[16px] text-[#0F172A]">
                      {getLocalizedProductName(row, lang)}
                    </div>
                    <div className="text-[12px] text-[#475569] font-mono-num">
                      {row.sku} • {row.isLoose ? "Loose" : "Packaged"}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] uppercase tracking-wide text-[#475569]">
                      {t.compare.yourPrice}
                    </div>
                    <div className="font-mono-num text-[16px] font-bold text-[#0F172A]">
                      {row.sellerNormalizedPerUnitPaise !== null
                        ? `${formatPaise(row.sellerNormalizedPerUnitPaise)}/${row.normalizedLabel}`
                        : "—"}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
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
                            {/* Neutral Marketplace Chip: surface-alt, 3px left border #94A3B8, 24px high, plain text */}
                            <span className="inline-flex items-center h-6 px-2.5 rounded-[8px] bg-[#F1F5F9] border-l-[3px] border-l-[#94A3B8] text-[12px] font-medium text-[#0F172A]">
                              {l.marketplace}
                            </span>
                            <span className="text-[13px] font-medium text-[#0F172A]">
                              {l.listingTitle}
                            </span>
                            <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-[8px] bg-white border border-[#E2E8F0] text-[#475569]">
                              Pack: {l.packSize}
                            </span>

                            {/* Stale data warning badge after 24h */}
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

                          {/* Loose vegetable vs branded pack warning */}
                          {l.looseVsBrandedWarning && (
                            <div className="text-[12px] text-[#92400E] bg-[#FFFBEB] px-2 py-1 rounded-[4px] inline-flex items-center gap-1.5">
                              <Info className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {interpolate(t.compare.looseWarning, { pack: l.packSize })}
                              </span>
                            </div>
                          )}

                          {/* ProductMatch confidence confirmation */}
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

                        {/* Right Price / Status Cell — NEVER blank */}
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

                {/* Required exact non-affiliation disclaimer under every comparison */}
                <p className="text-[12px] text-[#475569] pt-2 border-t border-[#E2E8F0]">
                  {t.compare.disclaimer}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
