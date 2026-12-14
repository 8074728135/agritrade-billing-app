"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Download } from "lucide-react";
import { AppShell, type SellerSummary } from "@/components/AppShell";
import { getDictionary, type AppLanguage } from "@/i18n";
import { formatPaise } from "@/lib/money";
import { useStoreRealtimeListener } from "@/lib/use-realtime";

interface PeriodStats {
  salesTotalPaise: number;
  invoiceCount: number;
  taxCollectedPaise: number;
}

interface ReportsPayload {
  month: string;
  periods: {
    today: PeriodStats;
    thisWeek: PeriodStats;
    thisMonth: PeriodStats;
  };
  topProducts: Array<{
    productId: string;
    name: string;
    salesPaise: number;
    lineCount: number;
  }>;
  gstSummary: Array<{
    rateBps: number;
    taxablePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    totalTaxPaise: number;
  }>;
}

export function ReportsClient({ seller }: { seller: SellerSummary }) {
  const [lang, setLang] = useState<AppLanguage>(seller.preferredLanguage);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
  const [report, setReport] = useState<ReportsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const t = getDictionary(lang);

  const loadReports = useCallback(async () => {
    try {
      const res = await fetch(`/api/reports?month=${encodeURIComponent(month)}`);
      if (res.ok) {
        const data = (await res.json()) as ReportsPayload;
        setReport(data);
      }
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  useStoreRealtimeListener(
    useCallback(
      (ev) => {
        if (
          ev.type === "invoice:created" ||
          ev.type === "invoice:cancelled" ||
          ev.type === "order:placed"
        ) {
          void loadReports();
        }
      },
      [loadReports],
    ),
  );

  const maxTopSales = Math.max(1, ...(report?.topProducts.map((p) => p.salesPaise) ?? [1]));

  return (
    <AppShell seller={seller} onLanguageChanged={setLang}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[22px] md:text-[24px] leading-8 font-semibold text-[#0F172A]">
            {t.reports.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="report-month" className="text-[13px] font-medium text-[#475569]">
              {t.reports.monthSelector}:
            </label>
            <input
              id="report-month"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="min-h-[44px] px-3 rounded-[4px] border border-[#CBD5E1] bg-white font-mono-num"
            />
            <a
              href={`/api/reports/csv?month=${encodeURIComponent(month)}`}
              className="min-h-[44px] px-4 rounded-[4px] bg-[#047857] hover:bg-[#065F46] text-white font-semibold inline-flex items-center gap-1.5 text-[13px]"
            >
              <Download className="w-4 h-4" />
              {t.reports.exportCsv}
            </a>
          </div>
        </div>

        {loading || !report ? (
          <div className="elevation-1 p-6 text-center text-[#475569]">{t.common.loading}</div>
        ) : (
          <>
            {/* Period KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  { label: t.reports.today, data: report.periods.today },
                  { label: t.reports.thisWeek, data: report.periods.thisWeek },
                  { label: t.reports.thisMonth, data: report.periods.thisMonth },
                ] as const
              ).map((card) => (
                <div key={card.label} className="elevation-1 p-4 space-y-2">
                  <div className="text-[13px] font-semibold text-[#475569]">{card.label}</div>
                  <div className="font-mono-num text-[24px] font-bold text-[#0F172A]">
                    {formatPaise(card.data.salesTotalPaise)}
                  </div>
                  <div className="flex justify-between text-[12px] text-[#475569] pt-1 border-t border-[#E2E8F0]">
                    <span>
                      {t.reports.invoicesCount}:{" "}
                      <strong className="font-mono-num text-[#0F172A]">
                        {card.data.invoiceCount}
                      </strong>
                    </span>
                    <span>
                      {t.reports.taxCollected}:{" "}
                      <strong className="font-mono-num text-[#0F172A]">
                        {formatPaise(card.data.taxCollectedPaise)}
                      </strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Top 5 Products Chart with Explicit Text Labels */}
            <div className="elevation-1 p-4 space-y-3">
              <h2 className="text-[16px] font-semibold text-[#0F172A]">
                {t.reports.topProducts}
              </h2>
              {report.topProducts.length === 0 ? (
                <p className="text-[13px] text-[#475569]">{t.common.noData}</p>
              ) : (
                <div className="space-y-3">
                  {report.topProducts.map((item) => {
                    const pct = Math.max(6, Math.round((item.salesPaise / maxTopSales) * 100));
                    return (
                      <div key={item.productId} className="space-y-1">
                        <div className="flex justify-between gap-2 text-[13px]">
                          <span className="font-medium text-[#0F172A]">
                            {item.name} ({item.lineCount} lines)
                          </span>
                          <span className="font-mono-num font-semibold text-[#0F172A]">
                            {formatPaise(item.salesPaise)}
                          </span>
                        </div>
                        <div className="w-full h-3 bg-[#F1F5F9] rounded-[4px] overflow-hidden">
                          <div
                            className="h-full bg-[#047857] rounded-[4px]"
                            style={{ width: `${pct}%` }}
                            role="img"
                            aria-label={`${item.name}: ${formatPaise(item.salesPaise)}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Monthly GST Summary by Rate */}
            <div className="elevation-1 overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#E2E8F0] font-semibold text-[16px]">
                {t.reports.gstSummary} ({report.month})
              </div>
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[12px] font-semibold">
                  <tr>
                    <th className="py-3 px-3">{t.reports.rate}</th>
                    <th className="py-3 px-3 text-right">{t.reports.taxableValue}</th>
                    <th className="py-3 px-3 text-right">{t.reports.cgst}</th>
                    <th className="py-3 px-3 text-right">{t.reports.sgst}</th>
                    <th className="py-3 px-3 text-right">{t.reports.igst}</th>
                    <th className="py-3 px-3 text-right">{t.reports.totalTax}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-[13px]">
                  {report.gstSummary.map((row, idx) => (
                    <tr
                      key={row.rateBps}
                      className={`data-row ${idx % 2 === 1 ? "bg-[#F8FAFC]" : "bg-white"}`}
                    >
                      <td className="py-2.5 px-3 font-mono-num font-semibold">
                        {(row.rateBps / 100).toFixed(0)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatPaise(row.taxablePaise)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatPaise(row.cgstPaise)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatPaise(row.sgstPaise)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatPaise(row.igstPaise)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                        {formatPaise(row.totalTaxPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
