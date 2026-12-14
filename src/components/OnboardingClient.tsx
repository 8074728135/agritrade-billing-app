"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell, type SellerSummary } from "@/components/AppShell";
import { getDictionary, LANGUAGE_OPTIONS, type AppLanguage } from "@/i18n";
import { INDIAN_STATES, validateGstin } from "@/lib/states";

export function OnboardingClient({ seller }: { seller: SellerSummary }) {
  const router = useRouter();
  const [lang, setLang] = useState<AppLanguage>(seller.preferredLanguage);
  const [businessName, setBusinessName] = useState(seller.businessName);
  const [ownerName, setOwnerName] = useState(seller.ownerName);
  const [address, setAddress] = useState(seller.address);
  const [stateCode, setStateCode] = useState(seller.stateCode);
  const [gstin, setGstin] = useState(seller.gstin ?? "");
  const [taxMode, setTaxMode] = useState(seller.taxMode);
  const [upiId, setUpiId] = useState(seller.upiId);
  const [bankDetails, setBankDetails] = useState(seller.bankDetails ?? "");
  const [preferredLanguage, setPreferredLanguage] = useState<AppLanguage>(seller.preferredLanguage);
  const [invoicePrefix, setInvoicePrefix] = useState(seller.invoicePrefix);
  const [roundOffEnabled, setRoundOffEnabled] = useState(seller.roundOffEnabled);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const t = getDictionary(lang);
  const gstinCheck = validateGstin(gstin);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);

    if (!gstinCheck.valid) {
      setError(gstinCheck.error ?? "Invalid GSTIN");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/seller/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName,
          ownerName,
          address,
          stateCode,
          gstin,
          taxMode,
          upiId,
          bankDetails,
          preferredLanguage,
          invoicePrefix,
          roundOffEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.error);
        return;
      }
      setLang(preferredLanguage);
      setSavedMsg(t.onboarding.saved);
      router.refresh();
    } catch {
      setError(t.common.error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell seller={seller} onLanguageChanged={setLang}>
      <div className="max-w-[720px] mx-auto">
        <div className="elevation-1 p-4 sm:p-6">
          <h1 className="text-[22px] md:text-[24px] leading-8 font-semibold text-[#0F172A]">
            {t.onboarding.title}
          </h1>
          <p className="text-[14px] text-[#475569] mt-1 mb-4">{t.onboarding.subtitle}</p>

          <div className="mb-4 p-3 rounded-[4px] bg-[#FFFBEB] text-[#92400E] text-[12px] leading-5">
            {t.onboarding.gstNotice}
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-[4px] bg-[#FEF2F2] text-[#B91C1C] text-[13px] font-medium"
            >
              {error}
            </div>
          )}

          {savedMsg && (
            <div
              role="status"
              className="mb-4 p-3 rounded-[4px] bg-[#ECFDF5] text-[#047857] text-[13px] font-medium"
            >
              {savedMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ob-biz" className="block text-[13px] font-medium mb-1">
                  {t.onboarding.businessName}
                </label>
                <input
                  id="ob-biz"
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                />
              </div>
              <div>
                <label htmlFor="ob-owner" className="block text-[13px] font-medium mb-1">
                  {t.onboarding.ownerName}
                </label>
                <input
                  id="ob-owner"
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ob-addr" className="block text-[13px] font-medium mb-1">
                {t.onboarding.address}
              </label>
              <textarea
                id="ob-addr"
                rows={2}
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full min-h-[44px] p-3 rounded-[4px] border border-[#CBD5E1] bg-white"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ob-state" className="block text-[13px] font-medium mb-1">
                  {t.onboarding.state}
                </label>
                <select
                  id="ob-state"
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.code} — {st.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ob-tax" className="block text-[13px] font-medium mb-1">
                  {t.onboarding.taxMode}
                </label>
                <select
                  id="ob-tax"
                  value={taxMode}
                  onChange={(e) => setTaxMode(e.target.value as SellerSummary["taxMode"])}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                >
                  <option value="REGULAR">{t.onboarding.taxRegular}</option>
                  <option value="COMPOSITION">{t.onboarding.taxComposition}</option>
                  <option value="UNREGISTERED">{t.onboarding.taxUnregistered}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ob-gstin" className="block text-[13px] font-medium mb-1">
                  {t.onboarding.gstin}
                </label>
                <input
                  id="ob-gstin"
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="33AABCK1234M1Z5"
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white font-mono-num"
                />
                {!gstinCheck.valid && (
                  <p className="mt-1 text-[12px] text-[#B91C1C] font-medium">
                    {gstinCheck.error}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="ob-upi" className="block text-[13px] font-medium mb-1">
                  {t.onboarding.upiId}
                </label>
                <input
                  id="ob-upi"
                  type="text"
                  required
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="shopname@okaxis"
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="ob-lang" className="block text-[13px] font-medium mb-1">
                  {t.onboarding.preferredLanguage}
                </label>
                <select
                  id="ob-lang"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value as AppLanguage)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.nativeLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ob-prefix" className="block text-[13px] font-medium mb-1">
                  {t.onboarding.invoicePrefix}
                </label>
                <input
                  id="ob-prefix"
                  type="text"
                  maxLength={4}
                  required
                  value={invoicePrefix}
                  onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white font-mono-num"
                />
              </div>
              <div className="flex items-end">
                <label className="min-h-[44px] flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={roundOffEnabled}
                    onChange={(e) => setRoundOffEnabled(e.target.checked)}
                    className="w-5 h-5 accent-[#047857]"
                  />
                  <span className="text-[13px] font-medium">{t.onboarding.roundOffEnabled}</span>
                </label>
              </div>
            </div>

            <div>
              <label htmlFor="ob-bank" className="block text-[13px] font-medium mb-1">
                {t.onboarding.bankDetails}
              </label>
              <input
                id="ob-bank"
                type="text"
                value={bankDetails}
                onChange={(e) => setBankDetails(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
              />
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold disabled:opacity-50"
              >
                {saving ? t.common.loading : t.onboarding.saveProfile}
              </button>
            </div>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
