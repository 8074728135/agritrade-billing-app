"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Store, User } from "lucide-react";
import { getDictionary, LANGUAGE_OPTIONS, type AppLanguage } from "@/i18n";
import { INDIAN_STATES, validateGstin } from "@/lib/states";

interface StoreOption {
  id: string;
  businessName: string;
  stateCode: string;
}

export function LoginClient({ initialPortal = "owner" }: { initialPortal?: "owner" | "customer" }) {
  const router = useRouter();
  const [lang, setLang] = useState<AppLanguage>("en");
  const [portal, setPortal] = useState<"owner" | "customer">(initialPortal);
  const [ownerTab, setOwnerTab] = useState<"password" | "otp">("password");
  const [customerTab, setCustomerTab] = useState<"signin" | "register">("signin");

  // Owner password login
  const [ownerIdentifier, setOwnerIdentifier] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");

  // Owner Phone + OTP
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [devOtp, setDevOtp] = useState<string | null>(null);

  // Customer Sign In
  const [custIdentifier, setCustIdentifier] = useState("");
  const [custPassword, setCustPassword] = useState("");

  // Customer Create Account
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [regStoreId, setRegStoreId] = useState("");
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regState, setRegState] = useState("33");
  const [regAddress, setRegAddress] = useState("");
  const [regGstin, setRegGstin] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const t = getDictionary(lang);

  useEffect(() => {
    let active = true;
    fetch("/api/stores")
      .then((r) => r.json())
      .then((d: { stores?: StoreOption[] }) => {
        if (!active || !d.stores) return;
        setStores(d.stores);
        if (d.stores.length > 0) {
          setRegStoreId((prev) => prev || d.stores![0].id);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function handleOwnerPasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: ownerIdentifier, password: ownerPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.error);
        return;
      }
      router.push(data.onboardingCompleted ? "/billing" : "/onboarding");
      router.refresh();
    } catch {
      setError(t.common.error);
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestOtp() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.error);
        return;
      }
      setOtpSent(true);
      setDevOtp(data.devOtp ?? null);
    } catch {
      setError(t.common.error);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, otp }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.error);
        return;
      }
      router.push(data.onboardingCompleted ? "/billing" : "/onboarding");
      router.refresh();
    } catch {
      setError(t.common.error);
    } finally {
      setLoading(false);
    }
  }

  async function handleCustomerLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/customer/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: custIdentifier, password: custPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.error);
        return;
      }
      router.push("/portal");
      router.refresh();
    } catch {
      setError(t.common.error);
    } finally {
      setLoading(false);
    }
  }

  async function handleCustomerRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const gstCheck = validateGstin(regGstin);
    if (!gstCheck.valid) {
      setError(gstCheck.error ?? "Invalid GSTIN");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/customer/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sellerId: regStoreId,
          name: regName,
          phone: regPhone,
          email: regEmail,
          password: regPassword,
          stateCode: regState,
          address: regAddress,
          gstin: regGstin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.error);
        return;
      }
      router.push("/portal");
      router.refresh();
    } catch {
      setError(t.common.error);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center px-4 py-6">
      <div className="w-full max-w-[460px]">
        {/* Header & Language Switcher */}
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-[4px] bg-[#047857] text-white font-bold text-sm">
              AT
            </span>
            <div>
              <h1 className="text-[18px] leading-6 font-semibold text-[#0F172A]">
                {t.appName}
              </h1>
              <p className="text-[12px] leading-4 text-[#475569]">{t.tagline}</p>
            </div>
          </div>
          <select
            aria-label={t.onboarding.preferredLanguage}
            value={lang}
            onChange={(e) => setLang(e.target.value as AppLanguage)}
            className="h-[44px] py-0 px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white text-[12px] font-medium text-[#0F172A]"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.nativeLabel}
              </option>
            ))}
          </select>
        </div>

        {/* Auth Card */}
        <div className="elevation-1 p-4 sm:p-6">
          <h2 className="text-[20px] leading-7 font-semibold text-[#0F172A]">
            {t.auth.welcome}
          </h2>
          <p className="text-[13px] leading-5 text-[#475569] mt-1 mb-4">
            {t.auth.subtitle}
          </p>

          {/* Portal Switcher: Owner Dashboard vs Customer Portal */}
          <div className="grid grid-cols-2 gap-2 mb-4" role="tablist" aria-label="Portal selection">
            <button
              type="button"
              role="tab"
              aria-selected={portal === "owner"}
              onClick={() => {
                setPortal("owner");
                setError(null);
              }}
              className={`min-h-[44px] px-3 rounded-[4px] border font-semibold text-[13px] inline-flex items-center justify-center gap-1.5 transition-colors ${
                portal === "owner"
                  ? "bg-[#047857] text-white border-[#047857]"
                  : "bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F1F5F9]"
              }`}
            >
              <Store className="w-4 h-4 shrink-0" />
              <span>{t.auth.ownerPortal}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={portal === "customer"}
              onClick={() => {
                setPortal("customer");
                setError(null);
              }}
              className={`min-h-[44px] px-3 rounded-[4px] border font-semibold text-[13px] inline-flex items-center justify-center gap-1.5 transition-colors ${
                portal === "customer"
                  ? "bg-[#047857] text-white border-[#047857]"
                  : "bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F1F5F9]"
              }`}
            >
              <User className="w-4 h-4 shrink-0" />
              <span>{t.auth.customerPortal}</span>
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 px-3 py-2.5 rounded-[4px] bg-[#FEF2F2] border border-[#B91C1C]/30 text-[#B91C1C] text-[13px] font-medium"
            >
              {error}
            </div>
          )}

          {/* OWNER PORTAL LOGIN */}
          {portal === "owner" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1 bg-[#F1F5F9] p-1 rounded-[4px]">
                <button
                  type="button"
                  onClick={() => {
                    setOwnerTab("password");
                    setError(null);
                  }}
                  className={`min-h-[44px] px-2 rounded-[4px] text-[12px] font-semibold ${
                    ownerTab === "password"
                      ? "bg-white text-[#047857] border border-[#CBD5E1]"
                      : "text-[#475569] hover:text-[#0F172A]"
                  }`}
                >
                  {t.auth.emailPassTab}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOwnerTab("otp");
                    setError(null);
                  }}
                  className={`min-h-[44px] px-2 rounded-[4px] text-[12px] font-semibold ${
                    ownerTab === "otp"
                      ? "bg-white text-[#047857] border border-[#CBD5E1]"
                      : "text-[#475569] hover:text-[#0F172A]"
                  }`}
                >
                  {t.auth.phoneOtpTab}
                </button>
              </div>

              {ownerTab === "password" ? (
                <form onSubmit={handleOwnerPasswordLogin} className="space-y-4">
                  <div>
                    <label htmlFor="owner-id" className="block text-[13px] font-medium text-[#0F172A] mb-1">
                      {t.auth.ownerUsernameLabel}
                    </label>
                    <input
                      id="owner-id"
                      type="text"
                      required
                      autoComplete="username"
                      value={ownerIdentifier}
                      onChange={(e) => setOwnerIdentifier(e.target.value)}
                      placeholder={t.auth.ownerUsernamePlaceholder}
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label htmlFor="owner-pass" className="block text-[13px] font-medium text-[#0F172A] mb-1">
                      {t.auth.passwordLabel}
                    </label>
                    <input
                      id="owner-pass"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={ownerPassword}
                      onChange={(e) => setOwnerPassword(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white text-[#0F172A]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold disabled:opacity-50"
                  >
                    {loading ? t.common.loading : t.auth.signIn}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div>
                    <label htmlFor="otp-phone" className="block text-[13px] font-medium text-[#0F172A] mb-1">
                      {t.auth.phoneLabel}
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="otp-phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                        placeholder={t.auth.phonePlaceholder}
                        className="flex-1 min-w-0 min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white text-[#0F172A] font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={handleRequestOtp}
                        disabled={loading}
                        className="min-h-[44px] px-3 rounded-[4px] bg-white border border-[#CBD5E1] text-[#0F172A] font-semibold hover:bg-[#F1F5F9] whitespace-nowrap"
                      >
                        {t.auth.sendOtp}
                      </button>
                    </div>
                  </div>

                  {devOtp && (
                    <div className="p-2.5 rounded-[4px] bg-[#ECFDF5] text-[#047857] text-[12px] font-medium">
                      {t.auth.devOtpNotice} <span className="font-mono-num font-bold">{devOtp}</span>
                    </div>
                  )}

                  {otpSent && (
                    <>
                      <div>
                        <label htmlFor="otp-code" className="block text-[13px] font-medium text-[#0F172A] mb-1">
                          {t.auth.otpLabel}
                        </label>
                        <input
                          id="otp-code"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          value={otp}
                          onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                          placeholder={t.auth.otpPlaceholder}
                          className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white text-[#0F172A] font-mono-num"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold disabled:opacity-50"
                      >
                        {loading ? t.common.loading : t.auth.verifyOtp}
                      </button>
                    </>
                  )}
                </form>
              )}
            </div>
          )}

          {/* CUSTOMER PORTAL LOGIN & CREATE ACCOUNT */}
          {portal === "customer" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1 bg-[#F1F5F9] p-1 rounded-[4px]">
                <button
                  type="button"
                  onClick={() => {
                    setCustomerTab("signin");
                    setError(null);
                  }}
                  className={`min-h-[44px] px-2 rounded-[4px] text-[12px] font-semibold ${
                    customerTab === "signin"
                      ? "bg-white text-[#047857] border border-[#CBD5E1]"
                      : "text-[#475569] hover:text-[#0F172A]"
                  }`}
                >
                  {t.auth.signIn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomerTab("register");
                    setError(null);
                  }}
                  className={`min-h-[44px] px-2 rounded-[4px] text-[12px] font-semibold ${
                    customerTab === "register"
                      ? "bg-white text-[#047857] border border-[#CBD5E1]"
                      : "text-[#475569] hover:text-[#0F172A]"
                  }`}
                >
                  {t.auth.registerTab}
                </button>
              </div>

              {customerTab === "signin" ? (
                <form onSubmit={handleCustomerLogin} className="space-y-4">
                  <div>
                    <label htmlFor="cust-id" className="block text-[13px] font-medium text-[#0F172A] mb-1">
                      {t.auth.customerIdentifierLabel}
                    </label>
                    <input
                      id="cust-id"
                      type="text"
                      required
                      value={custIdentifier}
                      onChange={(e) => setCustIdentifier(e.target.value)}
                      placeholder={t.auth.customerIdentifierPlaceholder}
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label htmlFor="cust-pass" className="block text-[13px] font-medium text-[#0F172A] mb-1">
                      {t.auth.passwordLabel}
                    </label>
                    <input
                      id="cust-pass"
                      type="password"
                      required
                      value={custPassword}
                      onChange={(e) => setCustPassword(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white text-[#0F172A]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold disabled:opacity-50"
                  >
                    {loading ? t.common.loading : t.auth.signIn}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleCustomerRegister} className="space-y-3">
                  <div>
                    <label htmlFor="creg-store" className="block text-[12px] font-medium mb-1">
                      {t.auth.storeLabel}
                    </label>
                    <select
                      id="creg-store"
                      required
                      value={regStoreId}
                      onChange={(e) => setRegStoreId(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                    >
                      {stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.businessName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="creg-name" className="block text-[12px] font-medium mb-1">
                      {t.auth.fullNameLabel}
                    </label>
                    <input
                      id="creg-name"
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="creg-phone" className="block text-[12px] font-medium mb-1">
                        {t.auth.phoneLabel}
                      </label>
                      <input
                        id="creg-phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value.replace(/\D/g, ""))}
                        className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
                      />
                    </div>
                    <div>
                      <label htmlFor="creg-state" className="block text-[12px] font-medium mb-1">
                        {t.auth.stateLabel}
                      </label>
                      <select
                        id="creg-state"
                        value={regState}
                        onChange={(e) => setRegState(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white"
                      >
                        {INDIAN_STATES.map((st) => (
                          <option key={st.code} value={st.code}>
                            {st.code} — {st.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="creg-email" className="block text-[12px] font-medium mb-1">
                        {t.auth.emailLabel} (optional)
                      </label>
                      <input
                        id="creg-email"
                        type="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                      />
                    </div>
                    <div>
                      <label htmlFor="creg-pass" className="block text-[12px] font-medium mb-1">
                        {t.auth.passwordLabel}
                      </label>
                      <input
                        id="creg-pass"
                        type="password"
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="creg-addr" className="block text-[12px] font-medium mb-1">
                      {t.auth.addressLabel}
                    </label>
                    <input
                      id="creg-addr"
                      type="text"
                      value={regAddress}
                      onChange={(e) => setRegAddress(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1]"
                    />
                  </div>
                  <div>
                    <label htmlFor="creg-gstin" className="block text-[12px] font-medium mb-1">
                      {t.auth.gstinOptionalLabel}
                    </label>
                    <input
                      id="creg-gstin"
                      type="text"
                      maxLength={15}
                      value={regGstin}
                      onChange={(e) => setRegGstin(e.target.value.toUpperCase())}
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] font-mono-num"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading || !regStoreId}
                    className="w-full min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold disabled:opacity-50"
                  >
                    {loading ? t.common.loading : t.auth.createAccount}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
