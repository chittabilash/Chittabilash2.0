import { useMemo, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FileText,
  Search,
} from "lucide-react";
import { LedgerEntry } from "../types";
import { CellValue, exportWorkbookXlsx } from "../utils/excelExport";
import { formatDateTimeBn, formatINR } from "../utils/formatters";
import { exportReportPdf } from "../utils/pdfExport";

export type ReportGranularity = "daily" | "weekly" | "monthly" | "yearly";

interface ReportsTabProps {
  ledgerEntries: LedgerEntry[];
  onNotify: (message: string) => void;
}

interface PeriodBucket {
  key: string;
  label: string;
  sortTime: number;
  cashSales: number;
  dueCollections: number;
  totalCashIn: number;
  realizedCost: number;
  expenses: number;
  netProfit: number;
  entries: LedgerEntry[];
  sellerSummary: string;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMondayStart(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function getPeriodMeta(
  date: Date,
  granularity: ReportGranularity
): { key: string; label: string; sortTime: number } {
  const bnDate = new Intl.DateTimeFormat("bn-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const bnShort = new Intl.DateTimeFormat("bn-IN", {
    day: "numeric",
    month: "short",
  });

  if (granularity === "daily") {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    return {
      key: toLocalDateKey(start),
      label: bnDate.format(start),
      sortTime: start.getTime(),
    };
  }

  if (granularity === "weekly") {
    const start = getMondayStart(date);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return {
      key: `week-${toLocalDateKey(start)}`,
      label: `${bnShort.format(start)} – ${bnDate.format(end)}`,
      sortTime: start.getTime(),
    };
  }

  if (granularity === "monthly") {
    const start = new Date(date.getFullYear(), date.getMonth(), 1);
    const label = new Intl.DateTimeFormat("bn-IN", {
      month: "long",
      year: "numeric",
    }).format(start);
    return {
      key: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(
        2,
        "0"
      )}`,
      label,
      sortTime: start.getTime(),
    };
  }

  const start = new Date(date.getFullYear(), 0, 1);
  return {
    key: String(start.getFullYear()),
    label: `${start.getFullYear().toLocaleString("bn-IN", {
      useGrouping: false,
    })} সাল`,
    sortTime: start.getTime(),
  };
}

function aggregateByGranularity(
  entries: LedgerEntry[],
  granularity: ReportGranularity
): PeriodBucket[] {
  const map = new Map<
    string,
    {
      key: string;
      label: string;
      sortTime: number;
      cashSales: number;
      dueCollections: number;
      realizedCost: number;
      expenses: number;
      entries: LedgerEntry[];
      sellerCounts: Map<string, number>;
    }
  >();

  for (const entry of entries) {
    const dt = new Date(entry.date);
    if (Number.isNaN(dt.getTime())) continue;
    const meta = getPeriodMeta(dt, granularity);
    let bucket = map.get(meta.key);
    if (!bucket) {
      bucket = {
        key: meta.key,
        label: meta.label,
        sortTime: meta.sortTime,
        cashSales: 0,
        dueCollections: 0,
        realizedCost: 0,
        expenses: 0,
        entries: [],
        sellerCounts: new Map(),
      };
      map.set(meta.key, bucket);
    }

    if (entry.type === "cash_sale") {
      bucket.cashSales += entry.amount;
      bucket.realizedCost += entry.realizedCost;
    } else if (entry.type === "due_collection") {
      bucket.dueCollections += entry.amount;
      bucket.realizedCost += entry.realizedCost;
    } else if (entry.type === "expense") {
      bucket.expenses += entry.amount;
    }

    bucket.entries.push(entry);
    if (entry.soldBy) {
      bucket.sellerCounts.set(
        entry.soldBy,
        (bucket.sellerCounts.get(entry.soldBy) || 0) + 1
      );
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.sortTime - a.sortTime)
    .map((b) => {
      const totalCashIn = b.cashSales + b.dueCollections;
      const netProfit = totalCashIn - b.realizedCost - b.expenses;
      const sellerSummary = Array.from(b.sellerCounts.entries())
        .map(([u, count]) => `${u} (${count})`)
        .join(", ");

      return {
        key: b.key,
        label: b.label,
        sortTime: b.sortTime,
        cashSales: b.cashSales,
        dueCollections: b.dueCollections,
        totalCashIn,
        realizedCost: b.realizedCost,
        expenses: b.expenses,
        netProfit,
        entries: b.entries,
        sellerSummary,
      };
    });
}

const GRANULARITY_LABELS: Record<ReportGranularity, string> = {
  daily: "দৈনিক হিসাব",
  weekly: "সাপ্তাহিক হিসাব",
  monthly: "মাসিক হিসাব",
  yearly: "বাৎসরিক হিসাব",
};

const SUMMARY_HEADERS = [
  "সময়কাল",
  "মোট লেনদেন",
  "নগদ বিক্রি (₹)",
  "বাকি আদায় (₹)",
  "মোট নগদ জমা (₹)",
  "পণ্যের ক্রয়মূল্য (₹)",
  "দোকান খরচ (₹)",
  "প্রকৃত নিট লাভ (₹)",
  "বিক্রেতা / ইউজার",
];

function bucketsToExcelRows(buckets: PeriodBucket[]): CellValue[][] {
  return buckets.map((b) => [
    b.label,
    b.entries.length,
    Math.round(b.cashSales),
    Math.round(b.dueCollections),
    Math.round(b.totalCashIn),
    Math.round(b.realizedCost),
    Math.round(b.expenses),
    Math.round(b.netProfit),
    b.sellerSummary || "-",
  ]);
}

function entriesToExcelRows(entries: LedgerEntry[]): CellValue[][] {
  return entries.map((e) => [
    formatDateTimeBn(e.date),
    e.type === "cash_sale"
      ? "নগদ বিক্রি"
      : e.type === "due_collection"
      ? "বাকি আদায়"
      : "দোকান খরচ",
    e.title,
    e.partyOrCategory,
    e.soldBy || "-",
    Math.round(e.amount),
    Math.round(e.realizedCost),
    e.note || "",
  ]);
}

export default function ReportsTab({
  ledgerEntries,
  onNotify,
}: ReportsTabProps) {
  const [granularity, setGranularity] = useState<ReportGranularity>("daily");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const dailyBuckets = useMemo(
    () => aggregateByGranularity(ledgerEntries, "daily"),
    [ledgerEntries]
  );
  const weeklyBuckets = useMemo(
    () => aggregateByGranularity(ledgerEntries, "weekly"),
    [ledgerEntries]
  );
  const monthlyBuckets = useMemo(
    () => aggregateByGranularity(ledgerEntries, "monthly"),
    [ledgerEntries]
  );
  const yearlyBuckets = useMemo(
    () => aggregateByGranularity(ledgerEntries, "yearly"),
    [ledgerEntries]
  );

  // Quick snapshot for Today / This Week / This Month / This Year
  const currentSnapshots = useMemo(() => {
    const now = new Date();
    const todayKey = getPeriodMeta(now, "daily").key;
    const weekKey = getPeriodMeta(now, "weekly").key;
    const monthKey = getPeriodMeta(now, "monthly").key;
    const yearKey = getPeriodMeta(now, "yearly").key;

    const findOrZero = (list: PeriodBucket[], key: string) =>
      list.find((b) => b.key === key) || {
        totalCashIn: 0,
        expenses: 0,
        netProfit: 0,
        entries: [],
      };

    return {
      today: findOrZero(dailyBuckets, todayKey),
      week: findOrZero(weeklyBuckets, weekKey),
      month: findOrZero(monthlyBuckets, monthKey),
      year: findOrZero(yearlyBuckets, yearKey),
    };
  }, [dailyBuckets, weeklyBuckets, monthlyBuckets, yearlyBuckets]);

  const activeBuckets = useMemo(() => {
    const source =
      granularity === "daily"
        ? dailyBuckets
        : granularity === "weekly"
        ? weeklyBuckets
        : granularity === "monthly"
        ? monthlyBuckets
        : yearlyBuckets;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return source;
    return source.filter(
      (b) =>
        b.label.toLowerCase().includes(q) ||
        b.sellerSummary.toLowerCase().includes(q) ||
        b.entries.some(
          (e) =>
            e.title.toLowerCase().includes(q) ||
            e.partyOrCategory.toLowerCase().includes(q) ||
            (e.soldBy || "").toLowerCase().includes(q)
        )
    );
  }, [
    granularity,
    dailyBuckets,
    weeklyBuckets,
    monthlyBuckets,
    yearlyBuckets,
    searchQuery,
  ]);

  const activeTotals = useMemo(() => {
    return activeBuckets.reduce(
      (acc, b) => ({
        cashSales: acc.cashSales + b.cashSales,
        dueCollections: acc.dueCollections + b.dueCollections,
        totalCashIn: acc.totalCashIn + b.totalCashIn,
        realizedCost: acc.realizedCost + b.realizedCost,
        expenses: acc.expenses + b.expenses,
        netProfit: acc.netProfit + b.netProfit,
        count: acc.count + b.entries.length,
      }),
      {
        cashSales: 0,
        dueCollections: 0,
        totalCashIn: 0,
        realizedCost: 0,
        expenses: 0,
        netProfit: 0,
        count: 0,
      }
    );
  }, [activeBuckets]);

  const handleExportCurrentExcel = () => {
    const dateTag = new Date().toISOString().slice(0, 10);
    const filteredEntries = activeBuckets.flatMap((b) => b.entries);

    exportWorkbookXlsx(`chittabilas-${granularity}-${dateTag}.xlsx`, [
      {
        name: GRANULARITY_LABELS[granularity],
        headers: SUMMARY_HEADERS,
        rows: bucketsToExcelRows(activeBuckets),
        columnWidths: [24, 14, 16, 16, 18, 18, 16, 18, 24],
      },
      {
        name: "বিস্তারিত লেনদেন",
        headers: [
          "তারিখ ও সময়",
          "ধরন",
          "বিবরণ",
          "ক্রেতা / খাত",
          "বিক্রেতা",
          "টাকা (₹)",
          "ক্রয়মূল্য (₹)",
          "নোট",
        ],
        rows: entriesToExcelRows(filteredEntries),
        columnWidths: [22, 14, 32, 22, 16, 14, 14, 24],
      },
    ]);
    onNotify(`${GRANULARITY_LABELS[granularity]} Excel (.xlsx) ডাউনলোড হয়েছে`);
  };

  const handleExportAllExcel = () => {
    const dateTag = new Date().toISOString().slice(0, 10);
    exportWorkbookXlsx(`chittabilas-all-reports-${dateTag}.xlsx`, [
      {
        name: "দৈনিক হিসাব",
        headers: SUMMARY_HEADERS,
        rows: bucketsToExcelRows(dailyBuckets),
        columnWidths: [24, 14, 16, 16, 18, 18, 16, 18, 24],
      },
      {
        name: "সাপ্তাহিক হিসাব",
        headers: SUMMARY_HEADERS,
        rows: bucketsToExcelRows(weeklyBuckets),
        columnWidths: [26, 14, 16, 16, 18, 18, 16, 18, 24],
      },
      {
        name: "মাসিক হিসাব",
        headers: SUMMARY_HEADERS,
        rows: bucketsToExcelRows(monthlyBuckets),
        columnWidths: [22, 14, 16, 16, 18, 18, 16, 18, 24],
      },
      {
        name: "বাৎসরিক হিসাব",
        headers: SUMMARY_HEADERS,
        rows: bucketsToExcelRows(yearlyBuckets),
        columnWidths: [18, 14, 16, 16, 18, 18, 16, 18, 24],
      },
      {
        name: "সকল লেনদেন",
        headers: [
          "তারিখ ও সময়",
          "ধরন",
          "বিবরণ",
          "ক্রেতা / খাত",
          "বিক্রেতা",
          "টাকা (₹)",
          "ক্রয়মূল্য (₹)",
          "নোট",
        ],
        rows: entriesToExcelRows(ledgerEntries),
        columnWidths: [22, 14, 32, 22, 16, 14, 14, 24],
      },
    ]);
    onNotify("সমস্ত দৈনিক, সাপ্তাহিক, মাসিক ও বাৎসরিক রিপোর্ট Excel (.xlsx) ডাউনলোড হয়েছে");
  };

  const toPdfRows = (list: PeriodBucket[]) =>
    list.map((b) => ({
      label: b.label,
      count: b.entries.length,
      cashSales: b.cashSales,
      dueCollections: b.dueCollections,
      expenses: b.expenses,
      netProfit: b.netProfit,
      sellerSummary: b.sellerSummary,
    }));

  const handleExportCurrentPdf = async () => {
    setPdfBusy(true);
    try {
      const dateTag = new Date().toISOString().slice(0, 10);
      const filteredEntries = activeBuckets.flatMap((b) => b.entries);
      await exportReportPdf({
        filename: `chittabilas-${granularity}-${dateTag}.pdf`,
        reportTitle: GRANULARITY_LABELS[granularity],
        subtitle: "সময়ভিত্তিক বিক্রি, খরচ ও নিট লাভের রিপোর্ট",
        totals: {
          totalCashIn: activeTotals.totalCashIn,
          expenses: activeTotals.expenses,
          netProfit: activeTotals.netProfit,
          count: activeTotals.count,
        },
        sections: [
          {
            title: GRANULARITY_LABELS[granularity],
            rows: toPdfRows(activeBuckets),
          },
        ],
        entries: filteredEntries,
      });
      onNotify(`${GRANULARITY_LABELS[granularity]} PDF ডাউনলোড হয়েছে`);
    } catch {
      onNotify("PDF তৈরি করতে সমস্যা হয়েছে");
    } finally {
      setPdfBusy(false);
    }
  };

  const handleExportAllPdf = async () => {
    setPdfBusy(true);
    try {
      const dateTag = new Date().toISOString().slice(0, 10);
      const totalCashIn = ledgerEntries.reduce(
        (s, e) => (e.type !== "expense" ? s + e.amount : s),
        0
      );
      const realizedCost = ledgerEntries.reduce(
        (s, e) => (e.type !== "expense" ? s + e.realizedCost : s),
        0
      );
      const expenses = ledgerEntries.reduce(
        (s, e) => (e.type === "expense" ? s + e.amount : s),
        0
      );
      await exportReportPdf({
        filename: `chittabilas-all-reports-${dateTag}.pdf`,
        reportTitle: "সম্পূর্ণ হিসাব রিপোর্ট",
        subtitle: "দৈনিক, সাপ্তাহিক, মাসিক ও বাৎসরিক সারসংক্ষেপ",
        totals: {
          totalCashIn,
          expenses,
          netProfit: totalCashIn - realizedCost - expenses,
          count: ledgerEntries.length,
        },
        sections: [
          { title: "দৈনিক হিসাব", rows: toPdfRows(dailyBuckets) },
          { title: "সাপ্তাহিক হিসাব", rows: toPdfRows(weeklyBuckets) },
          { title: "মাসিক হিসাব", rows: toPdfRows(monthlyBuckets) },
          { title: "বাৎসরিক হিসাব", rows: toPdfRows(yearlyBuckets) },
        ],
        entries: ledgerEntries,
      });
      onNotify("সম্পূর্ণ রিপোর্ট PDF ডাউনলোড হয়েছে");
    } catch {
      onNotify("PDF তৈরি করতে সমস্যা হয়েছে");
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Snapshot Strip: Today, This Week, This Month, This Year */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {(
          [
            { id: "daily" as const, title: "আজকের হিসাব", snap: currentSnapshots.today },
            { id: "weekly" as const, title: "এই সপ্তাহের হিসাব", snap: currentSnapshots.week },
            { id: "monthly" as const, title: "এই মাসের হিসাব", snap: currentSnapshots.month },
            { id: "yearly" as const, title: "এই বছরের হিসাব", snap: currentSnapshots.year },
          ] as const
        ).map((card) => {
          const isSelected = granularity === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                setGranularity(card.id);
                setExpandedKey(null);
              }}
              className={`text-left bg-[#FFFEFA] rounded-2xl p-4 border transition-all cursor-pointer shadow-xs ${
                isSelected
                  ? "border-[#8B0D47] ring-1 ring-[#8B0D47]/20 bg-gradient-to-br from-[#FFFEFA] to-[#FDF4E2]"
                  : "border-[#E7D5BC] hover:border-[#D49317]"
              }`}
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#6B4C5A]">
                <span>{card.title}</span>
                <Calendar className="w-4 h-4 text-[#8B0D47]" />
              </div>
              <p className="text-2xl font-bold font-mono-num text-[#2A121E] mt-2">
                {formatINR(card.snap.totalCashIn)}
              </p>
              <p className="text-xs mt-1 tabular-nums flex items-center justify-between gap-2">
                <span
                  className={
                    card.snap.netProfit >= 0
                      ? "text-emerald-700 font-medium"
                      : "text-[#9E1151] font-medium"
                  }
                >
                  নিট লাভ {formatINR(card.snap.netProfit)}
                </span>
                <span className="text-[#8D6E7B]">
                  {card.snap.entries.length} এন্ট্রি
                </span>
              </p>
            </button>
          );
        })}
      </section>

      {/* Toolbar: Granularity Switcher, Search & Excel Export */}
      <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#FAF2E1] border border-[#EFE3CE] rounded-lg overflow-x-auto">
            {(
              [
                { id: "daily", label: "প্রতিদিন" },
                { id: "weekly", label: "প্রতি সপ্তাহ" },
                { id: "monthly", label: "প্রতি মাস" },
                { id: "yearly", label: "প্রতি বছর" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setGranularity(tab.id);
                  setExpandedKey(null);
                }}
                className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  granularity === tab.id
                    ? "bg-[#FFFEFA] text-[#8B0D47] shadow-xs"
                    : "text-[#6B4C5A] hover:text-[#2A121E]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCurrentExcel}
              disabled={activeBuckets.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Excel</span>
            </button>

            <button
              type="button"
              onClick={handleExportCurrentPdf}
              disabled={activeBuckets.length === 0 || pdfBusy}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#A31253] hover:brightness-110 disabled:opacity-45 rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              <span>{pdfBusy ? "PDF হচ্ছে..." : "PDF"}</span>
            </button>

            <button
              type="button"
              onClick={handleExportAllExcel}
              disabled={ledgerEntries.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 min-h-[42px] text-xs font-semibold text-[#5A2D41] bg-[#FAF2E1] hover:bg-[#F3E5C8] border border-[#E5C99B] disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>সব (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={handleExportAllPdf}
              disabled={ledgerEntries.length === 0 || pdfBusy}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 min-h-[42px] text-xs font-semibold text-[#5A2D41] border border-[#E7D5BC] bg-[#FCF8EE] hover:bg-[#FAF2E1] disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>সব (.pdf)</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#EFE3CE]">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#8D6E7B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="তারিখ, মাস, পণ্য বা বিক্রেতার নাম খুঁজুন..."
              className="w-full pl-10 pr-4 py-2 min-h-[42px] text-sm bg-[#FCF8EE] border border-[#E7D5BC] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6B4C5A] tabular-nums">
            <span>
              নগদ + আদায়:{" "}
              <strong className="font-mono-num text-[#2A121E]">
                {formatINR(activeTotals.totalCashIn)}
              </strong>
            </span>
            <span>
              খরচ:{" "}
              <strong className="font-mono-num text-[#9E1151]">
                {formatINR(activeTotals.expenses)}
              </strong>
            </span>
            <span>
              নিট লাভ:{" "}
              <strong
                className={`font-mono-num ${
                  activeTotals.netProfit >= 0
                    ? "text-emerald-700"
                    : "text-[#9E1151]"
                }`}
              >
                {formatINR(activeTotals.netProfit)}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Period Breakdown List */}
      <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl overflow-hidden shadow-xs">
        {activeBuckets.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6B4C5A]">
            এই সময়কালের জন্য কোনো লেনদেন পাওয়া যায়নি।
          </div>
        ) : (
          <div className="divide-y divide-[#EFE3CE]">
            {activeBuckets.map((bucket) => {
              const isExpanded = expandedKey === bucket.key;
              return (
                <div key={bucket.key} className="p-4 sm:p-5">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedKey(isExpanded ? null : bucket.key)
                    }
                    className="w-full text-left flex flex-col md:flex-row md:items-center md:justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-[#6E0A37]">
                          {bucket.label}
                        </h3>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-[#8D6E7B] shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#8D6E7B] shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-[#6B4C5A] mt-0.5 tabular-nums">
                        {bucket.entries.length}টি লেনদেন
                        {bucket.sellerSummary
                          ? ` · বিক্রেতা: ${bucket.sellerSummary}`
                          : ""}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5 shrink-0">
                      <div>
                        <p className="text-[11px] text-[#6B4C5A]">নগদ বিক্রি</p>
                        <p className="text-sm font-semibold font-mono-num text-[#2A121E]">
                          {formatINR(bucket.cashSales)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#6B4C5A]">বাকি আদায়</p>
                        <p className="text-sm font-semibold font-mono-num text-[#2A121E]">
                          {formatINR(bucket.dueCollections)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#6B4C5A]">দোকান খরচ</p>
                        <p className="text-sm font-semibold font-mono-num text-[#9E1151]">
                          {formatINR(bucket.expenses)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#6B4C5A]">নিট লাভ</p>
                        <p
                          className={`text-sm font-bold font-mono-num ${
                            bucket.netProfit >= 0
                              ? "text-emerald-700"
                              : "text-[#9E1151]"
                          }`}
                        >
                          {formatINR(bucket.netProfit)}
                        </p>
                      </div>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="mt-4 pt-3 border-t border-[#EFE3CE] divide-y divide-[#F4EBD9]">
                      {bucket.entries.map((entry) => {
                        const isExpense = entry.type === "expense";
                        return (
                          <div
                            key={entry.id}
                            className="py-2.5 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#2A121E] truncate">
                                {entry.title}
                                {entry.soldBy && (
                                  <span className="text-xs font-normal text-[#8D6E7B] ml-1.5">
                                    ({entry.soldBy})
                                  </span>
                                )}
                              </p>
                              <p className="text-[#6B4C5A] mt-0.5">
                                {entry.type === "cash_sale"
                                  ? "নগদ বিক্রি"
                                  : entry.type === "due_collection"
                                  ? "বাকি আদায়"
                                  : "দোকান খরচ"}{" "}
                                · {entry.partyOrCategory} ·{" "}
                                {formatDateTimeBn(entry.date)}
                              </p>
                            </div>
                            <span
                              className={`text-sm font-semibold font-mono-num shrink-0 ${
                                isExpense ? "text-[#9E1151]" : "text-emerald-700"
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
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
