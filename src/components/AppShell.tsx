"use client";

import React, { useEffect, useState, useCallback, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ShoppingCart,
  Package,
  Users,
  FileText,
  Warehouse,
  BarChart3,
  Scale,
  Store,
  LogOut,
  Wifi,
  WifiOff,
  RefreshCw,
  Download,
} from "lucide-react";
import {
  getDictionary,
  interpolate,
  LANGUAGE_OPTIONS,
  type AppLanguage,
} from "@/i18n";
import {
  loadOfflineInvoiceQueue,
  syncOfflineInvoicesNow,
} from "@/lib/offline-queue";
import { connectHybridStoreRealtime } from "@/lib/use-realtime";

export interface SellerSummary {
  id: string;
  businessName: string;
  ownerName: string;
  phone: string;
  email: string | null;
  gstin: string | null;
  stateCode: string;
  address: string;
  upiId: string;
  bankDetails: string | null;
  preferredLanguage: AppLanguage;
  taxMode: "REGULAR" | "COMPOSITION" | "UNREGISTERED";
  invoicePrefix: string;
  roundOffEnabled: boolean;
  onboardingCompleted: boolean;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function AppShell({
  seller,
  children,
  onLanguageChanged,
  onSynced,
}: {
  seller: SellerSummary;
  children: React.ReactNode;
  onLanguageChanged?: (lang: AppLanguage) => void;
  onSynced?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [lang, setLang] = useState<AppLanguage>(seller.preferredLanguage);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [liveAlert, setLiveAlert] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const isOnline = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener("online", onStoreChange);
      window.addEventListener("offline", onStoreChange);
      return () => {
        window.removeEventListener("online", onStoreChange);
        window.removeEventListener("offline", onStoreChange);
      };
    },
    () => (typeof navigator !== "undefined" ? navigator.onLine : true),
    () => true,
  );

  const pendingCount = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener("storage", onStoreChange);
      window.addEventListener("agritrade-queue-updated", onStoreChange);
      return () => {
        window.removeEventListener("storage", onStoreChange);
        window.removeEventListener("agritrade-queue-updated", onStoreChange);
      };
    },
    () => loadOfflineInvoiceQueue().length,
    () => 0,
  );

  const t = getDictionary(lang);

  const handleSync = useCallback(async () => {
    if (syncing || !navigator.onLine) return;
    const queue = loadOfflineInvoiceQueue();
    if (queue.length === 0) return;
    setSyncing(true);
    try {
      const result = await syncOfflineInvoicesNow();
      window.dispatchEvent(new Event("agritrade-queue-updated"));
      if (result.syncedCount > 0) {
        setSyncNotice(interpolate(t.status.syncSuccess, { count: result.syncedCount }));
        onSynced?.();
        router.refresh();
      }
    } catch {
      // Keep queued items safely in localStorage if sync fails
    } finally {
      setSyncing(false);
    }
  }, [syncing, t.status.syncSuccess, onSynced, router]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const onOnline = () => {
      void handleSync();
    };
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    const disconnectRealtime = connectHybridStoreRealtime("owner", (parsed) => {
      window.dispatchEvent(new CustomEvent("agritrade-realtime", { detail: parsed }));
      if (parsed.type === "order:placed" && parsed.message) {
        setLiveAlert(parsed.message);
      }
    });

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      disconnectRealtime();
    };
  }, [handleSync]);

  async function handleLangChange(nextLang: AppLanguage) {
    setLang(nextLang);
    onLanguageChanged?.(nextLang);
    try {
      await fetch("/api/seller/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferredLanguage: nextLang }),
      });
      router.refresh();
    } catch {
      // Offline: UI updates immediately via local state
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const navItems = [
    { href: "/billing", label: t.nav.billing, icon: ShoppingCart },
    { href: "/catalogue", label: t.nav.catalogue, icon: Package },
    { href: "/invoices", label: t.nav.invoices, icon: FileText },
    { href: "/customers", label: t.nav.customers, icon: Users },
    { href: "/stock", label: t.nav.stock, icon: Warehouse },
    { href: "/reports", label: t.nav.reports, icon: BarChart3 },
    { href: "/compare", label: t.nav.compare, icon: Scale },
    { href: "/onboarding", label: t.nav.onboarding, icon: Store },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Top Bar */}
      <header className="no-print sticky top-0 z-30 bg-[#FFFFFF] border-b border-[#E2E8F0]">
        <div className="max-w-[1440px] mx-auto px-4 md:px-6 lg:px-10 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/billing"
              className="flex items-center gap-2 min-h-[44px] px-1 rounded-[4px]"
            >
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-[4px] bg-[#047857] text-white font-bold text-sm shrink-0">
                AT
              </span>
              <div className="min-w-0">
                <div className="text-[14px] md:text-[16px] font-semibold leading-5 truncate text-[#0F172A]">
                  {seller.businessName}
                </div>
                <div className="text-[11px] leading-4 text-[#475569] truncate">
                  {t.appName}
                </div>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Online/Offline Status Pill */}
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-[8px] text-[12px] font-medium ${
                isOnline
                  ? "bg-[#ECFDF5] text-[#047857]"
                  : "bg-[#FFFBEB] text-[#92400E]"
              }`}
              role="status"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isOnline ? "bg-[#10B981]" : "bg-[#92400E]"
                }`}
              />
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {isOnline ? t.status.online : t.status.offline}
              </span>
            </span>

            {installPrompt && (
              <button
                type="button"
                onClick={() => installPrompt.prompt()}
                className="min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white text-[#0F172A] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[#F1F5F9]"
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">{t.status.installApp}</span>
              </button>
            )}

            <Link
              href="/login?portal=customer"
              target="_blank"
              rel="noreferrer"
              className="min-h-[44px] px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#0F172A] text-[12px] font-medium inline-flex items-center"
            >
              {t.portal.openCustomerPortal}
            </Link>

            {/* Language Switcher */}
            <label className="sr-only" htmlFor="app-lang-select">
              {t.onboarding.preferredLanguage}
            </label>
            <select
              id="app-lang-select"
              value={lang}
              onChange={(e) => handleLangChange(e.target.value as AppLanguage)}
              className="h-[44px] py-0 px-2.5 rounded-[4px] border border-[#CBD5E1] bg-white text-[#0F172A] text-[12px] font-medium"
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
              aria-label={t.nav.logout}
              className="min-h-[44px] min-w-[44px] px-2.5 rounded-[4px] text-[#475569] hover:bg-[#F1F5F9] inline-flex items-center justify-center gap-1.5 text-[12px] font-medium"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">{t.nav.logout}</span>
            </button>
          </div>
        </div>

        {/* Desktop & Horizontal Scrollable Sub-Nav */}
        <nav
          aria-label="Main navigation"
          className="border-t border-[#E2E8F0] bg-[#FFFFFF]"
        >
          <div className="max-w-[1440px] mx-auto px-4 md:px-6 lg:px-10 flex items-center gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`min-h-[44px] px-3 py-2 text-[13px] font-medium whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors ${
                    active
                      ? "border-[#047857] text-[#047857] bg-[#ECFDF5]/50"
                      : "border-transparent text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* Live Customer Order / Store Update Banner */}
        {liveAlert && (
          <div className="bg-[#ECFDF5] border-t border-[#E2E8F0] px-4 md:px-6 lg:px-10 py-2">
            <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-2 text-[12px] text-[#047857] font-medium">
              <span>{liveAlert}</span>
              <button
                type="button"
                onClick={() => setLiveAlert(null)}
                className="min-h-[32px] px-2 rounded-[4px] hover:bg-white text-[#047857]"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        )}

        {/* Pending Offline Sync Banner */}
        {(pendingCount > 0 || syncNotice) && (
          <div className="bg-[#FFFBEB] border-t border-[#E2E8F0] px-4 md:px-6 lg:px-10 py-2">
            <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#92400E]">
              <span>
                {syncNotice ?? interpolate(t.status.pendingSync, { count: pendingCount })}
              </span>
              {pendingCount > 0 && isOnline && (
                <button
                  type="button"
                  onClick={handleSync}
                  disabled={syncing}
                  className="min-h-[44px] px-3 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                  {t.status.syncNow}
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 md:px-6 lg:px-10 py-4 md:py-6">
        {children}
      </main>
    </div>
  );
}
