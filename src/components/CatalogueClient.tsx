"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import { Search, Plus, Copy, Download, Eye, EyeOff, Edit3, Check, ImagePlus, Trash2 } from "lucide-react";
import { AppShell, type SellerSummary } from "@/components/AppShell";
import { ProductThumbnail, compressImageFileToDataUrl } from "@/components/ProductThumbnail";
import { getDictionary, getLocalizedProductName, type AppLanguage } from "@/i18n";
import { formatPaise, parseRupeesToPaise } from "@/lib/money";
import { GST_RATE_OPTIONS } from "@/lib/gst-config";
import { formatBaseStock, parseQuantityInputToThousandths, unitLabel, type UnitCode } from "@/lib/units";
import { useStoreRealtimeListener } from "@/lib/use-realtime";

export interface ProductRow {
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
  isLoose: boolean;
  lowStockThresholdBase: number;
  isActive: boolean;
  todayPricePaise: number | null;
  todayPriceUpdatedAt: string | null;
  yesterdayPricePaise: number | null;
  currentStockBaseUnits: number;
}

interface MandiSuggestionRow {
  sku: string;
  marketName: string;
  modalPricePaise: number;
  minPricePaise: number;
  maxPricePaise: number;
  reportedDate: string;
}

const CATEGORIES = [
  "Vegetables",
  "Fruits",
  "Grains & Pulses",
  "Dairy & Oils",
  "Spices & Condiments",
  "Packaged Goods",
  "Beverages & Snacks",
];

const CATEGORY_DEFAULTS: Record<string, { hsn: string; gstBps: number; unit: UnitCode; isLoose: boolean }> = {
  Vegetables: { hsn: "0702", gstBps: 0, unit: "KG", isLoose: true },
  Fruits: { hsn: "0803", gstBps: 0, unit: "KG", isLoose: true },
  "Grains & Pulses": { hsn: "1006", gstBps: 0, unit: "KG", isLoose: true },
  "Dairy & Oils": { hsn: "1512", gstBps: 500, unit: "LITRE", isLoose: false },
  "Spices & Condiments": { hsn: "0910", gstBps: 500, unit: "PACK", isLoose: false },
  "Packaged Goods": { hsn: "1905", gstBps: 1200, unit: "PACK", isLoose: false },
  "Beverages & Snacks": { hsn: "2106", gstBps: 1200, unit: "PACK", isLoose: false },
};

function paiseToInputStr(paise: number | null): string {
  if (paise === null || paise === undefined) return "";
  const rupees = Math.floor(paise / 100);
  const rem = paise % 100;
  return `${rupees}.${String(rem).padStart(2, "0")}`;
}

export function CatalogueClient({ seller }: { seller: SellerSummary }) {
  const [lang, setLang] = useState<AppLanguage>(seller.preferredLanguage);
  const [tab, setTab] = useState<"prices" | "catalogue">("prices");
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [includeHidden, setIncludeHidden] = useState(false);

  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({});
  const [priceSources, setPriceSources] = useState<Record<string, "MANUAL" | "IMPORT">>({});
  const [mandiSuggestions, setMandiSuggestions] = useState<Record<string, MandiSuggestionRow>>({});

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Add/Edit Product Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formSku, setFormSku] = useState("");
  const [formNameEn, setFormNameEn] = useState("");
  const [formNameTa, setFormNameTa] = useState("");
  const [formNameTe, setFormNameTe] = useState("");
  const [formNameHi, setFormNameHi] = useState("");
  const [formCategory, setFormCategory] = useState("Vegetables");
  const [formCustomCategory, setFormCustomCategory] = useState("");
  const [formImageUrl, setFormImageUrl] = useState("");
  const [formUnit, setFormUnit] = useState<UnitCode>("KG");
  const [formHsn, setFormHsn] = useState("0702");
  const [formGstBps, setFormGstBps] = useState(0);
  const [formIsLoose, setFormIsLoose] = useState(true);
  const [formThreshold, setFormThreshold] = useState("5000");
  const [formInitialPrice, setFormInitialPrice] = useState("");
  const [formInitialStock, setFormInitialStock] = useState("");
  const [imageError, setImageError] = useState<string | null>(null);

  const t = getDictionary(lang);

  const loadProducts = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/products?includeHidden=${includeHidden ? "true" : "false"}`,
      );
      if (!res.ok) return;
      const data = (await res.json()) as { products: ProductRow[] };
      setProducts(data.products);
      const nextInputs: Record<string, string> = {};
      for (const p of data.products) {
        nextInputs[p.id] = paiseToInputStr(p.todayPricePaise);
      }
      setPriceInputs(nextInputs);
    } finally {
      setLoading(false);
    }
  }, [includeHidden]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useStoreRealtimeListener(
    useCallback(
      (ev) => {
        if (ev.type === "price:updated" || ev.type === "product:updated" || ev.type === "stock:updated") {
          void loadProducts();
        }
      },
      [loadProducts],
    ),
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
        p.sku.toLowerCase().includes(q) ||
        p.hsnCode.toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter]);

  async function handleBulkSavePrices() {
    setBanner(null);
    setSaving(true);
    try {
      const payload: Array<{ productId: string; sellingPricePaise: number; source: "MANUAL" | "IMPORT" }> = [];
      for (const p of products) {
        if (!p.isActive) continue;
        const raw = (priceInputs[p.id] ?? "").trim();
        if (!raw) continue;
        const paise = parseRupeesToPaise(raw);
        if (paise < 0) throw new Error("Prices cannot be negative.");
        payload.push({
          productId: p.id,
          sellingPricePaise: paise,
          source: priceSources[p.id] ?? "MANUAL",
        });
      }

      if (payload.length === 0) {
        setBanner({ type: "error", text: "Enter at least one price to save." });
        return;
      }

      const res = await fetch("/api/prices/today", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prices: payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || t.common.error });
        return;
      }
      setBanner({ type: "success", text: `${t.catalogue.pricesSaved} (${data.updatedCount})` });
      await loadProducts();
    } catch (err) {
      setBanner({ type: "error", text: err instanceof Error ? err.message : t.common.error });
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyYesterday() {
    setBanner(null);
    setSaving(true);
    try {
      const res = await fetch("/api/prices/today", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || t.common.error });
        return;
      }
      setBanner({ type: "success", text: `${t.catalogue.pricesSaved} (${data.copiedCount})` });
      await loadProducts();
    } finally {
      setSaving(false);
    }
  }

  async function handleLoadMandi() {
    setBanner(null);
    const res = await fetch("/api/prices/mandi");
    if (!res.ok) return;
    const data = (await res.json()) as { suggestionsByProductId: Record<string, MandiSuggestionRow> };
    // Never overwrite seller's inputs automatically — only populate suggestion chips
    setMandiSuggestions(data.suggestionsByProductId);
  }

  function applyMandiSuggestion(productId: string, modalPricePaise: number) {
    setPriceInputs((prev) => ({
      ...prev,
      [productId]: paiseToInputStr(modalPricePaise),
    }));
    setPriceSources((prev) => ({ ...prev, [productId]: "IMPORT" }));
  }

  function openAddModal() {
    setEditingId(null);
    setFormSku("");
    setFormNameEn("");
    setFormNameTa("");
    setFormNameTe("");
    setFormNameHi("");
    setFormCategory("Vegetables");
    setFormCustomCategory("");
    setFormImageUrl("");
    setImageError(null);
    setFormUnit("KG");
    setFormHsn("0702");
    setFormGstBps(0);
    setFormIsLoose(true);
    setFormThreshold("5000");
    setFormInitialPrice("");
    setFormInitialStock("");
    setModalOpen(true);
  }

  function openEditModal(p: ProductRow) {
    setEditingId(p.id);
    setFormSku(p.sku);
    setFormNameEn(p.nameEn);
    setFormNameTa(p.nameTa);
    setFormNameTe(p.nameTe);
    setFormNameHi(p.nameHi);
    if (CATEGORIES.includes(p.category)) {
      setFormCategory(p.category);
      setFormCustomCategory("");
    } else {
      setFormCategory("__CUSTOM__");
      setFormCustomCategory(p.category);
    }
    setFormImageUrl(p.imageUrl ?? "");
    setImageError(null);
    setFormUnit(p.unit);
    setFormHsn(p.hsnCode);
    setFormGstBps(p.gstRateBps);
    setFormIsLoose(p.isLoose);
    setFormThreshold(String(p.lowStockThresholdBase));
    setFormInitialPrice("");
    setFormInitialStock("");
    setModalOpen(true);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    setImageError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setFormImageUrl(dataUrl);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : "Could not process image.");
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    setImageError(null);
    const resolvedCategory =
      formCategory === "__CUSTOM__" ? formCustomCategory.trim() : formCategory;
    if (!resolvedCategory || resolvedCategory.length < 2) {
      setImageError("Please choose or enter a valid category.");
      return;
    }

    setSaving(true);
    try {
      const stockThousandths =
        !editingId && formInitialStock.trim()
          ? parseQuantityInputToThousandths(formInitialStock, formUnit)
          : undefined;
      const payload = {
        ...(editingId ? {} : { sku: formSku || undefined }),
        nameEn: formNameEn,
        nameTa: formNameTa,
        nameTe: formNameTe,
        nameHi: formNameHi,
        category: resolvedCategory,
        imageUrl: formImageUrl.trim() ? formImageUrl.trim() : null,
        unit: formUnit,
        hsnCode: formHsn,
        gstRateBps: formGstBps,
        isLoose: formIsLoose,
        lowStockThresholdBase: Number.parseInt(formThreshold, 10) || 0,
        ...(!editingId && formInitialPrice
          ? { initialPricePaise: parseRupeesToPaise(formInitialPrice) }
          : {}),
        ...(typeof stockThousandths === "number" && stockThousandths > 0
          ? { initialStockThousandths: stockThousandths }
          : {}),
      };

      const res = await fetch(editingId ? `/api/products/${editingId}` : "/api/products", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setImageError(data.error || t.common.error);
        setBanner({ type: "error", text: data.error || t.common.error });
        return;
      }
      setBanner({
        type: "success",
        text: editingId
          ? `Updated ${formNameEn}`
          : `Added ${formNameEn} (${resolvedCategory})`,
      });
      setModalOpen(false);
      await loadProducts();
    } catch (err) {
      setImageError(err instanceof Error ? err.message : t.common.error);
      setBanner({ type: "error", text: err instanceof Error ? err.message : t.common.error });
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(p: ProductRow) {
    await fetch(`/api/products/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !p.isActive }),
    });
    await loadProducts();
  }

  return (
    <AppShell seller={seller} onLanguageChanged={setLang}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[22px] md:text-[24px] leading-8 font-semibold text-[#0F172A]">
            {t.catalogue.title}
          </h1>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={openAddModal}
              className="min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              {t.catalogue.addProduct}
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="flex gap-2 border-b border-[#E2E8F0]">
          <button
            type="button"
            onClick={() => setTab("prices")}
            className={`min-h-[44px] px-4 font-semibold text-[14px] border-b-2 ${
              tab === "prices"
                ? "border-[#047857] text-[#047857]"
                : "border-transparent text-[#475569] hover:text-[#0F172A]"
            }`}
          >
            {t.catalogue.tabTodaysPrices}
          </button>
          <button
            type="button"
            onClick={() => setTab("catalogue")}
            className={`min-h-[44px] px-4 font-semibold text-[14px] border-b-2 ${
              tab === "catalogue"
                ? "border-[#047857] text-[#047857]"
                : "border-transparent text-[#475569] hover:text-[#0F172A]"
            }`}
          >
            {t.catalogue.tabCatalogue}
          </button>
        </div>

        {banner && (
          <div
            role={banner.type === "error" ? "alert" : "status"}
            className={`p-3 rounded-[4px] text-[13px] font-medium ${
              banner.type === "error"
                ? "bg-[#FEF2F2] text-[#B91C1C]"
                : "bg-[#ECFDF5] text-[#047857]"
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* Search & Category Filter Chips */}
        <div className="elevation-1 p-3 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.catalogue.searchPlaceholder}
                aria-label={t.catalogue.searchPlaceholder}
                className="w-full min-h-[44px] pl-9 pr-3 rounded-[4px] border border-[#CBD5E1] bg-white"
              />
            </div>

            {tab === "catalogue" && (
              <label className="min-h-[44px] inline-flex items-center gap-2 px-2 cursor-pointer text-[13px] text-[#475569]">
                <input
                  type="checkbox"
                  checked={includeHidden}
                  onChange={(e) => setIncludeHidden(e.target.checked)}
                  className="w-5 h-5 accent-[#047857]"
                />
                {t.catalogue.showHidden}
              </label>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {["ALL", ...Array.from(new Set([...CATEGORIES, ...products.map((p) => p.category)]))].map((cat) => {
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[44px] px-3.5 rounded-[8px] text-[13px] font-medium whitespace-nowrap border ${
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

        {/* Today's Prices View */}
        {tab === "prices" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyYesterday}
                  disabled={saving}
                  className="min-h-[44px] px-3.5 rounded-[4px] bg-white border border-[#CBD5E1] text-[#0F172A] font-medium hover:bg-[#F1F5F9] inline-flex items-center gap-1.5 text-[13px]"
                >
                  <Copy className="w-4 h-4" />
                  {t.catalogue.copyYesterday}
                </button>
                <button
                  type="button"
                  onClick={handleLoadMandi}
                  className="min-h-[44px] px-3.5 rounded-[4px] bg-white border border-[#CBD5E1] text-[#0F172A] font-medium hover:bg-[#F1F5F9] inline-flex items-center gap-1.5 text-[13px]"
                >
                  <Download className="w-4 h-4" />
                  {t.catalogue.loadMandi}
                </button>
              </div>

              <button
                type="button"
                onClick={handleBulkSavePrices}
                disabled={saving}
                className="min-h-[44px] px-5 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold text-[14px]"
              >
                {saving ? t.common.loading : t.catalogue.bulkSave}
              </button>
            </div>

            <div className="elevation-1 divide-y divide-[#E2E8F0]">
              {loading ? (
                <div className="p-6 text-center text-[#475569]">{t.common.loading}</div>
              ) : (
                filteredProducts
                  .filter((p) => p.isActive)
                  .map((p, idx) => {
                    const suggestion = mandiSuggestions[p.id];
                    const updatedLabel = p.todayPriceUpdatedAt
                      ? new Date(p.todayPriceUpdatedAt).toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : t.catalogue.neverSet;

                    return (
                      <div
                        key={p.id}
                        className={`data-row p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          idx % 2 === 1 ? "bg-[#F8FAFC]" : "bg-white"
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <ProductThumbnail
                            name={getLocalizedProductName(p, lang)}
                            category={p.category}
                            imageUrl={p.imageUrl}
                            size="md"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-[14px] text-[#0F172A]">
                                {getLocalizedProductName(p, lang)}
                              </span>
                              <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-[8px] bg-[#F1F5F9] text-[#475569]">
                                {p.sku}
                              </span>
                              <span className="text-[12px] text-[#475569]">
                                /{unitLabel(p.unit)}
                              </span>
                            </div>
                          <div className="text-[12px] text-[#475569] mt-0.5 flex flex-wrap gap-x-3">
                            <span>
                              {t.catalogue.lastUpdated}: {updatedLabel}
                            </span>
                            {p.yesterdayPricePaise !== null && (
                              <span className="font-mono-num">
                                Yesterday: {formatPaise(p.yesterdayPricePaise)}
                              </span>
                            )}
                          </div>

                          {suggestion && (
                            <div className="mt-2 inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-[8px] bg-[#FFFBEB] text-[#92400E] text-[12px]">
                              <span>
                                {t.catalogue.mandiSuggestion} ({suggestion.marketName}):{" "}
                                <strong className="font-mono-num">
                                  {formatPaise(suggestion.modalPricePaise)}
                                </strong>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  applyMandiSuggestion(p.id, suggestion.modalPricePaise)
                                }
                                className="min-h-[32px] px-2.5 rounded-[4px] bg-[#047857] text-white font-semibold text-[12px] inline-flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                {t.catalogue.applySuggestion}
                              </button>
                            </div>
                          )}
                          </div>
                        </div>

                        {/* Locked Rupee Prefix Currency Input */}
                        <div className="flex items-center shrink-0">
                          <span className="min-h-[44px] px-3 inline-flex items-center bg-[#F1F5F9] border border-r-0 border-[#CBD5E1] rounded-l-[4px] font-mono-num font-semibold text-[#0F172A]">
                            ₹
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`${t.catalogue.yourPrice} - ${p.nameEn}`}
                            value={priceInputs[p.id] ?? ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPriceInputs((prev) => ({ ...prev, [p.id]: val }));
                              setPriceSources((prev) => ({ ...prev, [p.id]: "MANUAL" }));
                            }}
                            placeholder="0.00"
                            className="w-28 min-h-[44px] px-3 rounded-r-[4px] border border-[#CBD5E1] bg-white font-mono-num text-right text-[#0F172A]"
                          />
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        )}

        {/* Full Catalogue View */}
        {tab === "catalogue" && (
          <div className="elevation-1 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[12px] font-semibold text-[#0F172A]">
                <tr>
                  <th className="py-3 px-3">{t.catalogue.sku}</th>
                  <th className="py-3 px-3">Product</th>
                  <th className="py-3 px-3">{t.catalogue.category}</th>
                  <th className="py-3 px-3">{t.catalogue.hsnCode}</th>
                  <th className="py-3 px-3 text-center">{t.catalogue.gstRate}</th>
                  <th className="py-3 px-3 text-right">{t.catalogue.yourPrice}</th>
                  <th className="py-3 px-3 text-right">Stock</th>
                  <th className="py-3 px-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[13px]">
                {filteredProducts.map((p, idx) => (
                  <tr
                    key={p.id}
                    className={`data-row ${idx % 2 === 1 ? "bg-[#F8FAFC]" : "bg-white"} ${
                      !p.isActive ? "opacity-60" : ""
                    }`}
                  >
                    <td className="py-2 px-3 font-mono-num text-[11px] font-semibold text-[#475569]">
                      {p.sku}
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-2.5">
                        <ProductThumbnail
                          name={getLocalizedProductName(p, lang)}
                          category={p.category}
                          imageUrl={p.imageUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-[#0F172A]">
                            {getLocalizedProductName(p, lang)}
                          </div>
                          {lang !== "en" && (
                            <div className="text-[11px] text-[#475569]">{p.nameEn}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-[#475569]">{p.category}</td>
                    <td className="py-2 px-3 font-mono-num text-[#475569]">{p.hsnCode}</td>
                    <td className="py-2 px-3 text-center font-mono-num">
                      {(p.gstRateBps / 100).toFixed(0)}%
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num">
                      {p.todayPricePaise !== null
                        ? `${formatPaise(p.todayPricePaise)}/${unitLabel(p.unit)}`
                        : "—"}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num">
                      {formatBaseStock(p.currentStockBaseUnits, p.unit)}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="min-h-[44px] min-w-[44px] px-2.5 rounded-[4px] text-[#475569] hover:bg-[#F1F5F9] inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-4 h-4" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleActive(p)}
                        className="min-h-[44px] min-w-[44px] px-2.5 rounded-[4px] text-[#475569] hover:bg-[#F1F5F9] inline-flex items-center gap-1"
                      >
                        {p.isActive ? (
                          <>
                            <EyeOff className="w-4 h-4" />
                            <span>{t.catalogue.hideProduct}</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-4 h-4" />
                            <span>{t.catalogue.restoreProduct}</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="elevation-3 w-full max-w-[540px] max-h-[90vh] overflow-y-auto rounded-[4px] p-4 sm:p-6">
            <h2 className="text-[18px] font-semibold text-[#0F172A] mb-4">
              {editingId ? t.catalogue.editProduct : t.catalogue.addProduct}
            </h2>
            <form onSubmit={handleSaveProduct} className="space-y-3">
              {/* Product Photo Upload & URL */}
              <div className="p-3 rounded-[4px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[#0F172A]">
                    Product Photo (visible in Owner &amp; Customer Portal)
                  </span>
                  {formImageUrl && (
                    <button
                      type="button"
                      onClick={() => setFormImageUrl("")}
                      className="text-[12px] text-[#B91C1C] hover:underline inline-flex items-center gap-1 font-medium"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <ProductThumbnail
                    name={formNameEn || "Product"}
                    category={formCategory === "__CUSTOM__" ? formCustomCategory || "Vegetables" : formCategory}
                    imageUrl={formImageUrl}
                    size="lg"
                  />
                  <div className="flex-1 min-w-0 space-y-2">
                    <label className="min-h-[40px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[12px] font-semibold text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer">
                      <ImagePlus className="w-4 h-4 text-[#047857]" />
                      <span>Upload Photo from Device</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="sr-only"
                      />
                    </label>
                    <input
                      type="url"
                      value={formImageUrl.startsWith("data:") ? "" : formImageUrl}
                      onChange={(e) => setFormImageUrl(e.target.value)}
                      placeholder="Or paste image URL (https://...)"
                      className="w-full min-h-[38px] px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white text-[12px]"
                    />
                  </div>
                </div>
                {imageError && (
                  <p role="alert" className="text-[12px] text-[#B91C1C] font-medium">
                    {imageError}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium mb-1">{t.catalogue.nameEn}</label>
                  <input
                    type="text"
                    required
                    value={formNameEn}
                    onChange={(e) => setFormNameEn(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                  />
                </div>
                {!editingId && (
                  <div>
                    <label className="block text-[12px] font-medium mb-1">
                      {t.catalogue.sku} (optional)
                    </label>
                    <input
                      type="text"
                      value={formSku}
                      onChange={(e) => setFormSku(e.target.value.toUpperCase())}
                      placeholder="VEG-010"
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[12px] font-medium mb-1">{t.catalogue.nameTa}</label>
                  <input
                    type="text"
                    value={formNameTa}
                    onChange={(e) => setFormNameTa(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">{t.catalogue.nameTe}</label>
                  <input
                    type="text"
                    value={formNameTe}
                    onChange={(e) => setFormNameTe(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">{t.catalogue.nameHi}</label>
                  <input
                    type="text"
                    value={formNameHi}
                    onChange={(e) => setFormNameHi(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">{t.catalogue.category}</label>
                  <select
                    value={formCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setFormCategory(nextCat);
                      if (!editingId && CATEGORY_DEFAULTS[nextCat]) {
                        const defs = CATEGORY_DEFAULTS[nextCat];
                        setFormHsn(defs.hsn);
                        setFormGstBps(defs.gstBps);
                        setFormUnit(defs.unit);
                        setFormIsLoose(defs.isLoose);
                      }
                    }}
                    className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value="__CUSTOM__">+ Custom Category</option>
                  </select>
                </div>
                {formCategory === "__CUSTOM__" && (
                  <div>
                    <label className="block text-[12px] font-medium mb-1">
                      Custom Category Name
                    </label>
                    <input
                      type="text"
                      required
                      value={formCustomCategory}
                      onChange={(e) => setFormCustomCategory(e.target.value)}
                      placeholder="e.g. Organic Honey & Bakery"
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[12px] font-medium mb-1">{t.catalogue.unit}</label>
                  <select
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value as UnitCode)}
                    className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                  >
                    <option value="KG">kg</option>
                    <option value="G">g</option>
                    <option value="LITRE">Litre</option>
                    <option value="PIECE">Piece</option>
                    <option value="DOZEN">Dozen</option>
                    <option value="PACK">Pack</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">{t.catalogue.hsnCode}</label>
                  <input
                    type="text"
                    required
                    value={formHsn}
                    onChange={(e) => setFormHsn(e.target.value.replace(/\D/g, ""))}
                    className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">{t.catalogue.gstRate}</label>
                  <select
                    value={formGstBps}
                    onChange={(e) => setFormGstBps(Number.parseInt(e.target.value, 10))}
                    className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                  >
                    {GST_RATE_OPTIONS.map((r) => (
                      <option key={r.bps} value={r.bps}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">
                    {t.catalogue.lowStockThreshold}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formThreshold}
                    onChange={(e) => setFormThreshold(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
                  />
                </div>
                {!editingId && (
                  <>
                    <div>
                      <label className="block text-[12px] font-medium mb-1">
                        {t.catalogue.yourPrice} (₹)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={formInitialPrice}
                        onChange={(e) => setFormInitialPrice(e.target.value)}
                        placeholder="0.00"
                        className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num text-right"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium mb-1">
                        Opening Stock ({unitLabel(formUnit)})
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={formInitialStock}
                        onChange={(e) => setFormInitialStock(e.target.value)}
                        placeholder="e.g. 25"
                        className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num text-right"
                      />
                    </div>
                  </>
                )}
              </div>

              <label className="min-h-[44px] flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formIsLoose}
                  onChange={(e) => setFormIsLoose(e.target.checked)}
                  className="w-5 h-5 accent-[#047857]"
                />
                <span className="text-[13px] font-medium">{t.catalogue.isLoose}</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-[4px] border border-[#CBD5E1] bg-white text-[#0F172A] font-medium"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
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
