import { useEffect, useMemo, useRef } from "react";
import Chart from "chart.js/auto";
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  IndianRupee,
  Package,
  TrendingUp,
  Upload,
  Users,
} from "lucide-react";
import { CustomerDue, LedgerEntry, Product, TabId } from "../types";
import { formatDateTimeBn, formatINR } from "../utils/formatters";
import PWAInstallButton from "./PWAInstallButton";

interface DashboardTabProps {
  products: Product[];
  customerDues: CustomerDue[];
  ledgerEntries: LedgerEntry[];
  onNavigateTab: (tab: TabId) => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onImportJson: (file: File) => void;
}

const CHART_COLORS = [
  "#8B0D47",
  "#D49317",
  "#C81E68",
  "#15803D",
  "#1D4ED8",
  "#6D28D9",
  "#0F766E",
  "#B45309",
  "#4338CA",
  "#78716C",
];

export default function DashboardTab({
  products,
  customerDues,
  ledgerEntries,
  onNavigateTab,
  onExportJson,
  onExportCsv,
  onImportJson,
}: DashboardTabProps) {
  const doughnutCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const barCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const metrics = useMemo(() => {
    let totalInvestment = 0;
    let totalRetailValue = 0;
    let totalUnits = 0;
    let lowStockCount = 0;

    const categoryInvestments = new Map<string, number>();

    for (const p of products) {
      const inv = p.buyingPrice * p.stock;
      const ret = p.sellingPrice * p.stock;
      totalInvestment += inv;
      totalRetailValue += ret;
      totalUnits += p.stock;
      if (p.stock <= p.reorderThreshold) {
        lowStockCount += 1;
      }
      categoryInvestments.set(
        p.category,
        (categoryInvestments.get(p.category) || 0) + inv
      );
    }

    const potentialProfit = totalRetailValue - totalInvestment;
    const totalCustomerDues = customerDues.reduce((sum, d) => sum + d.totalDue, 0);
    const activeDueCustomers = customerDues.filter((d) => d.totalDue > 0).length;

    let totalCashIn = 0;
    let totalRealizedCost = 0;
    let totalExpenses = 0;

    for (const entry of ledgerEntries) {
      if (entry.type === "cash_sale" || entry.type === "due_collection") {
        totalCashIn += entry.amount;
        totalRealizedCost += entry.realizedCost;
      } else if (entry.type === "expense") {
        totalExpenses += entry.amount;
      }
    }

    const netRealizedProfit = totalCashIn - totalRealizedCost - totalExpenses;

    const sortedCategories = Array.from(categoryInvestments.entries()).sort(
      (a, b) => b[1] - a[1]
    );

    const top5ByPrice = [...products]
      .sort((a, b) => b.sellingPrice - a.sellingPrice)
      .slice(0, 5);

    const lowStockItems = products
      .filter((p) => p.stock <= p.reorderThreshold)
      .sort((a, b) => a.stock - b.stock)
      .slice(0, 5);

    return {
      totalInvestment,
      totalRetailValue,
      potentialProfit,
      totalUnits,
      lowStockCount,
      totalCustomerDues,
      activeDueCustomers,
      netRealizedProfit,
      sortedCategories,
      top5ByPrice,
      lowStockItems,
    };
  }, [products, customerDues, ledgerEntries]);

  useEffect(() => {
    const canvas = doughnutCanvasRef.current;
    if (!canvas) return;

    const labels = metrics.sortedCategories.map(([cat]) => cat);
    const values = metrics.sortedCategories.map(([, val]) => val);

    const chart = new Chart(canvas, {
      type: "doughnut",
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: labels.map(
              (_, idx) => CHART_COLORS[idx % CHART_COLORS.length]
            ),
            borderColor: "#FFFEFA",
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "62%",
        plugins: {
          legend: {
            position: "right",
            labels: {
              boxWidth: 10,
              padding: 10,
              font: {
                family: "'Hind Siliguri', sans-serif",
                size: 11,
              },
              color: "#4A2B39",
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const val = Number(ctx.raw || 0);
                return ` ${ctx.label}: ${formatINR(val)}`;
              },
            },
          },
        },
      },
    });

    return () => chart.destroy();
  }, [metrics.sortedCategories]);

  useEffect(() => {
    const canvas = barCanvasRef.current;
    if (!canvas) return;

    const labels = metrics.top5ByPrice.map((p) =>
      p.name.length > 20 ? p.name.slice(0, 20) + "…" : p.name
    );
    const sellingData = metrics.top5ByPrice.map((p) => p.sellingPrice);
    const buyingData = metrics.top5ByPrice.map((p) => p.buyingPrice);

    const chart = new Chart(canvas, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: "বিক্রয়মূল্য (₹)",
            data: sellingData,
            backgroundColor: "#8B0D47",
            borderRadius: 6,
            barPercentage: 0.65,
          },
          {
            label: "ক্রয়মূল্য (₹)",
            data: buyingData,
            backgroundColor: "#E4B649",
            borderRadius: 6,
            barPercentage: 0.65,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "top",
            align: "end",
            labels: {
              boxWidth: 10,
              font: {
                family: "'Hind Siliguri', sans-serif",
                size: 11,
              },
              color: "#4A2B39",
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) =>
                ` ${ctx.dataset.label}: ${formatINR(Number(ctx.raw || 0))}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              font: {
                family: "'Hind Siliguri', sans-serif",
                size: 11,
              },
              color: "#6B4C5A",
            },
          },
          y: {
            beginAtZero: true,
            grid: { color: "#F6ECE0" },
            ticks: {
              font: {
                family: "'JetBrains Mono', monospace",
                size: 11,
              },
              color: "#6B4C5A",
              callback: (val) => `₹${val}`,
            },
          },
        },
      },
    });

    return () => chart.destroy();
  }, [metrics.top5ByPrice]);

  return (
    <div className="space-y-4">
      {/* Compact Brand + Backup & Install Workspace Strip */}
      <section className="bg-gradient-to-r from-[#FFFEFA] via-[#FDF7EA] to-[#FAF0DC] border border-[#E5C99B] rounded-2xl px-4 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-3">
          <img
            src="/logo-chittabilas.png"
            alt="চিত্তবিলাস লোগো"
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-xl object-cover border border-[#D49317]/40 shrink-0"
          />
          <div>
            <h1 className="text-lg sm:text-xl font-display font-bold text-[#6E0A37] leading-tight">
              চিত্তবিলাস
            </h1>
            <p className="text-xs font-semibold text-[#B57810]">
              মন ছুঁয়ে যাক প্রতিটি পছন্দ
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton compact />

          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-[#4A2B39] bg-white/90 hover:bg-white border border-[#E5D2BA] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#8B0D47]" />
            <span>JSON ব্যাকআপ</span>
          </button>

          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-[#4A2B39] bg-white/90 hover:bg-white border border-[#E5D2BA] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#B57810]" />
            <span>রিস্টোর</span>
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportJson(file);
              e.target.value = "";
            }}
          />

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-[#4A2B39] bg-white/90 hover:bg-white border border-[#E5D2BA] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-700" />
            <span>স্টক CSV</span>
          </button>
        </div>
      </section>

      {/* Compact 5-Card KPI Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[#6B4C5A] text-xs font-medium">
            <span>মোট স্টক বিনিয়োগ</span>
            <span className="w-7 h-7 rounded-lg bg-[#FBF0D2] text-[#B57810] flex items-center justify-center shrink-0">
              <Package className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="mt-2">
            <p className="text-xl sm:text-2xl font-bold font-mono-num text-[#2A121E]">
              {formatINR(metrics.totalInvestment)}
            </p>
            <p className="text-[11px] text-[#6B4C5A] mt-0.5 tabular-nums">
              {products.length}টি পণ্য · {metrics.totalUnits} পিস
            </p>
          </div>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[#6B4C5A] text-xs font-medium">
            <span>সম্ভাব্য বিক্রয় ও লাভ</span>
            <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="mt-2">
            <p className="text-xl sm:text-2xl font-bold font-mono-num text-[#2A121E]">
              {formatINR(metrics.totalRetailValue)}
            </p>
            <p className="text-[11px] text-emerald-700 font-semibold mt-0.5 tabular-nums">
              লাভ {formatINR(metrics.potentialProfit)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab("analyzer")}
          className="text-left bg-[#FFFEFA] border border-[#E7D5BC] hover:border-[#D49317] rounded-xl p-4 flex flex-col justify-between transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#6B4C5A] text-xs font-medium">
            <span>কম স্টক</span>
            <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="mt-2">
            <p
              className={`text-xl sm:text-2xl font-bold font-mono-num ${
                metrics.lowStockCount > 0 ? "text-amber-700" : "text-[#2A121E]"
              }`}
            >
              {metrics.lowStockCount}টি পণ্য
            </p>
            <p className="text-[11px] text-[#6B4C5A] mt-0.5 flex items-center gap-1">
              <span>অ্যানালাইজার</span>
              <ArrowUpRight className="w-3 h-3" />
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("dues")}
          className="text-left bg-[#FFFEFA] border border-[#E7D5BC] hover:border-[#8B0D47]/50 rounded-xl p-4 flex flex-col justify-between transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#6B4C5A] text-xs font-medium">
            <span>কাস্টমার বাকি</span>
            <span className="w-7 h-7 rounded-lg bg-[#FCEAF2] text-[#8B0D47] flex items-center justify-center shrink-0">
              <Users className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="mt-2">
            <p className="text-xl sm:text-2xl font-bold font-mono-num text-[#8B0D47]">
              {formatINR(metrics.totalCustomerDues)}
            </p>
            <p className="text-[11px] text-[#6B4C5A] mt-0.5 tabular-nums">
              {metrics.activeDueCustomers} জন বাকি খাতায়
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("ledger")}
          className="col-span-2 lg:col-span-1 text-left bg-[#FFFEFA] border border-[#E7D5BC] hover:border-emerald-400 rounded-xl p-4 flex flex-col justify-between transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#6B4C5A] text-xs font-medium">
            <span>প্রকৃত নিট লাভ</span>
            <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <IndianRupee className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="mt-2">
            <p
              className={`text-xl sm:text-2xl font-bold font-mono-num ${
                metrics.netRealizedProfit >= 0 ? "text-emerald-700" : "text-rose-700"
              }`}
            >
              {formatINR(metrics.netRealizedProfit)}
            </p>
            <p className="text-[11px] text-[#6B4C5A] mt-0.5 flex items-center gap-1">
              <span>হিসাব খাতা খুলুন</span>
              <ArrowUpRight className="w-3 h-3" />
            </p>
          </div>
        </button>
      </section>

      {/* Balanced 2-Column Charts Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-xl p-4">
          <div className="flex items-baseline justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-[#2A121E]">
                ক্যাটাগরি অনুযায়ী বিনিয়োগ
              </h2>
              <p className="text-[11px] text-[#6B4C5A]">
                মোট স্টক পুঁজির বণ্টন (ক্রয়মূল্য অনুযায়ী)
              </p>
            </div>
            <span className="text-xs font-mono-num text-[#8B0D47] font-semibold">
              {metrics.sortedCategories.length} ক্যাটাগরি
            </span>
          </div>
          <div className="h-52 relative">
            {products.length > 0 ? (
              <canvas ref={doughnutCanvasRef} />
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-[#8F707D]">
                কোনো পণ্যের তথ্য নেই
              </div>
            )}
          </div>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-xl p-4">
          <div className="flex items-baseline justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-[#2A121E]">
                সর্বাধিক দামের সেরা ৫টি পণ্য
              </h2>
              <p className="text-[11px] text-[#6B4C5A]">
                বিক্রয়মূল্য বনাম ক্রয়মূল্য তুলনা
              </p>
            </div>
            <span className="text-xs text-[#6B4C5A]">টাকায় (₹)</span>
          </div>
          <div className="h-52 relative">
            {products.length > 0 ? (
              <canvas ref={barCanvasRef} />
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-[#8F707D]">
                কোনো পণ্যের তথ্য নেই
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Balanced 2-Column Compact Action Lists */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-xl p-4">
          <div className="flex items-center justify-between mb-2.5">
            <div>
              <h2 className="text-sm font-bold text-[#2A121E]">
                জরুরি স্টক সতর্কতা
              </h2>
              <p className="text-[11px] text-[#6B4C5A]">
                ন্যূনতম সীমার নিচে থাকা পণ্যসমূহ
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("analyzer")}
              className="text-xs font-semibold text-[#8B0D47] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              সব দেখুন
            </button>
          </div>

          {metrics.lowStockItems.length === 0 ? (
            <p className="text-xs text-[#6B4C5A] py-6 text-center">
              সব পণ্যের স্টক পর্যাপ্ত রয়েছে।
            </p>
          ) : (
            <div className="divide-y divide-[#F3E7D7]">
              {metrics.lowStockItems.map((item) => (
                <div
                  key={item.id}
                  className="py-2 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-[#2A121E] truncate">
                      {item.name}
                    </p>
                    <p className="text-[11px] text-[#6B4C5A] truncate">
                      {item.brand} · {item.category}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs sm:text-sm font-semibold font-mono-num text-amber-700">
                      বাকি {item.stock} পিস
                    </p>
                    <p className="text-[11px] text-[#8F707D] tabular-nums">
                      সর্বনিম্ন {item.reorderThreshold}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-xl p-4">
          <div className="flex items-center justify-between mb-2.5">
            <div>
              <h2 className="text-sm font-bold text-[#2A121E]">
                সাম্প্রতিক হিসাব এন্ট্রি
              </h2>
              <p className="text-[11px] text-[#6B4C5A]">
                সর্বশেষ বিক্রি, বাকি আদায় ও খরচ
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("ledger")}
              className="text-xs font-semibold text-[#8B0D47] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              হিসাব খাতা
            </button>
          </div>

          {ledgerEntries.length === 0 ? (
            <p className="text-xs text-[#6B4C5A] py-6 text-center">
              এখনও কোনো লেনদেন নথিভুক্ত হয়নি।
            </p>
          ) : (
            <div className="divide-y divide-[#F3E7D7]">
              {ledgerEntries.slice(0, 5).map((entry) => {
                const isExpense = entry.type === "expense";
                return (
                  <div
                    key={entry.id}
                    className="py-2 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium text-[#2A121E] truncate">
                        {entry.title}
                        {entry.soldBy && (
                          <span className="text-[11px] font-normal text-[#6B4C5A] ml-1">
                            ({entry.soldBy})
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#6B4C5A] truncate">
                        {entry.type === "cash_sale"
                          ? "নগদ বিক্রি"
                          : entry.type === "due_collection"
                          ? "বাকি আদায়"
                          : "দোকান খরচ"}{" "}
                        · {entry.partyOrCategory} · {formatDateTimeBn(entry.date)}
                      </p>
                    </div>
                    <span
                      className={`text-xs sm:text-sm font-semibold font-mono-num shrink-0 ${
                        isExpense ? "text-rose-700" : "text-emerald-700"
                      }`}
                    >
                      {isExpense ? "-" : "+"}
                      {formatINR(entry.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
