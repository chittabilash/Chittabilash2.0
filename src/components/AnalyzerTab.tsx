import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  Calculator,
  CheckCircle2,
  Loader2,
  Plus,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Product } from "../types";
import {
  calcGrossMarginPercent,
  calcUnitProfit,
  formatINR,
} from "../utils/formatters";
import { fetchJsonSafe } from "../utils/safeFetchJson";

interface AnalyzerTabProps {
  products: Product[];
  onQuickRestock: (productId: string, addQty: number) => void;
  onUpdateAiVelocities: (
    predictions: Array<{
      id: string;
      estimatedMonthlySales: number;
      demandNote: string;
    }>
  ) => void;
}

interface BudgetPlanRow {
  product: Product;
  orderQty: number;
  unitCost: number;
  totalCost: number;
  expectedRevenue: number;
  expectedProfit: number;
  reason: string;
}

export default function AnalyzerTab({
  products,
  onQuickRestock,
  onUpdateAiVelocities,
}: AnalyzerTabProps) {
  const [budgetInput, setBudgetInput] = useState<string>("5000");
  const [isAnalyzingVelocity, setIsAnalyzingVelocity] = useState(false);
  const [velocityError, setVelocityError] = useState<string | null>(null);
  const [velocityUpdated, setVelocityUpdated] = useState(false);

  const handleRunAiVelocity = async () => {
    if (products.length === 0) return;
    setIsAnalyzingVelocity(true);
    setVelocityError(null);
    setVelocityUpdated(false);
    try {
      const data = await fetchJsonSafe<{
        predictions?: Array<{
          id: string;
          estimatedMonthlySales: number;
          demandNote: string;
        }>;
      }>(
        "/api/analyze-sales-velocity",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ products }),
        },
        "এআই বিশ্লেষণ ব্যর্থ হয়েছে।"
      );
      if (Array.isArray(data.predictions)) {
        onUpdateAiVelocities(data.predictions);
        setVelocityUpdated(true);
      }
    } catch (err: unknown) {
      setVelocityError(
        err instanceof Error
          ? err.message
          : "এআই বিক্রয় গতি বিশ্লেষণ করতে সমস্যা হয়েছে।"
      );
    } finally {
      setIsAnalyzingVelocity(false);
    }
  };

  const analysis = useMemo(() => {
    const urgentReorders = products
      .filter((p) => p.stock <= p.reorderThreshold)
      .map((p) => {
        const targetStock = Math.max(
          p.reorderThreshold * 2,
          Math.ceil(p.monthlySalesVelocity * 0.75)
        );
        const suggestedQty = Math.max(targetStock - p.stock, 4);
        const estimatedCost = suggestedQty * p.buyingPrice;
        return {
          product: p,
          suggestedQty,
          estimatedCost,
        };
      })
      .sort((a, b) => a.product.stock - b.product.stock);

    const totalUrgentCost = urgentReorders.reduce(
      (sum, r) => sum + r.estimatedCost,
      0
    );

    const topPriced = [...products]
      .sort((a, b) => b.sellingPrice - a.sellingPrice)
      .slice(0, 5);

    const highMarginStars = [...products]
      .map((p) => ({
        product: p,
        marginPct: calcGrossMarginPercent(p.buyingPrice, p.sellingPrice),
        unitProfit: calcUnitProfit(p.buyingPrice, p.sellingPrice),
      }))
      .sort((a, b) => b.marginPct - a.marginPct)
      .slice(0, 5);

    // Capital Insights
    let totalInvestment = 0;
    let totalRetail = 0;
    let fastMovingCapital = 0;
    let slowMovingCapital = 0;

    const brandCapital = new Map<string, number>();
    const categoryCapital = new Map<string, number>();

    for (const p of products) {
      const inv = p.buyingPrice * p.stock;
      totalInvestment += inv;
      totalRetail += p.sellingPrice * p.stock;

      if (p.monthlySalesVelocity >= 15) {
        fastMovingCapital += inv;
      } else if (p.monthlySalesVelocity <= 8) {
        slowMovingCapital += inv;
      }

      brandCapital.set(p.brand, (brandCapital.get(p.brand) || 0) + inv);
      categoryCapital.set(
        p.category,
        (categoryCapital.get(p.category) || 0) + inv
      );
    }

    const avgMarginPct =
      totalRetail > 0
        ? Math.round(((totalRetail - totalInvestment) / totalRetail) * 1000) / 10
        : 0;

    const topCategory = Array.from(categoryCapital.entries()).sort(
      (a, b) => b[1] - a[1]
    )[0];
    const topBrand = Array.from(brandCapital.entries()).sort(
      (a, b) => b[1] - a[1]
    )[0];

    return {
      urgentReorders,
      totalUrgentCost,
      topPriced,
      highMarginStars,
      totalInvestment,
      avgMarginPct,
      fastMovingCapital,
      slowMovingCapital,
      topCategory,
      topBrand,
    };
  }, [products]);

  const budgetPlan = useMemo(() => {
    const budget = Math.max(0, Number(budgetInput) || 0);
    if (budget <= 0 || products.length === 0) {
      return { rows: [] as BudgetPlanRow[], totalSpent: 0, remaining: budget, projectedProfit: 0 };
    }

    // Rank products by reorder priority: urgent low stock + high monthly velocity + margin
    const scored = [...products]
      .filter((p) => p.buyingPrice > 0 && p.buyingPrice <= budget)
      .map((p) => {
        const isUrgent = p.stock <= p.reorderThreshold;
        const marginPct = calcGrossMarginPercent(p.buyingPrice, p.sellingPrice);
        const daysCover = p.monthlySalesVelocity > 0 ? (p.stock / p.monthlySalesVelocity) * 30 : 90;
        const score =
          (isUrgent ? 1000 : 0) +
          Math.max(0, 60 - daysCover) * 8 +
          p.monthlySalesVelocity * 3 +
          marginPct * 1.5;

        const desiredQty = isUrgent
          ? Math.max(p.reorderThreshold * 2 - p.stock, Math.ceil(p.monthlySalesVelocity * 0.5), 3)
          : Math.max(Math.ceil(p.monthlySalesVelocity * 0.4), 2);

        return {
          product: p,
          score,
          desiredQty,
          reason: isUrgent
            ? "জরুরি কম স্টক"
            : p.monthlySalesVelocity >= 20
            ? "দ্রুত বিক্রি হচ্ছে"
            : "উচ্চ লাভ মার্জিন",
        };
      })
      .sort((a, b) => b.score - a.score);

    let remaining = budget;
    const rows: BudgetPlanRow[] = [];

    // Pass 1: Allocate optimal batches up to desiredQty
    for (const candidate of scored) {
      if (remaining < candidate.product.buyingPrice) continue;
      const maxAffordable = Math.floor(remaining / candidate.product.buyingPrice);
      const qty = Math.min(candidate.desiredQty, maxAffordable);
      if (qty <= 0) continue;

      const totalCost = qty * candidate.product.buyingPrice;
      const expectedRevenue = qty * candidate.product.sellingPrice;
      const expectedProfit = expectedRevenue - totalCost;
      remaining -= totalCost;

      rows.push({
        product: candidate.product,
        orderQty: qty,
        unitCost: candidate.product.buyingPrice,
        totalCost,
        expectedRevenue,
        expectedProfit,
        reason: candidate.reason,
      });
    }

    const totalSpent = budget - remaining;
    const projectedProfit = rows.reduce((sum, r) => sum + r.expectedProfit, 0);

    return { rows, totalSpent, remaining, projectedProfit };
  }, [budgetInput, products]);

  return (
    <div className="space-y-6">
      {/* Capital Insights Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6B4C5A]">গড় গ্রস মার্জিন</p>
          <p className="text-2xl font-bold font-mono-num text-emerald-700 mt-2">
            {analysis.avgMarginPct}%
          </p>
          <p className="text-xs text-[#6B4C5A] mt-1">
            মোট বিনিয়োগ {formatINR(analysis.totalInvestment)}
          </p>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6B4C5A]">সর্বোচ্চ বিনিয়োগকৃত ক্যাটাগরি</p>
          <p className="text-lg font-bold text-[#2A121E] mt-2 truncate">
            {analysis.topCategory ? analysis.topCategory[0] : "—"}
          </p>
          <p className="text-xs font-mono-num text-[#6B4C5A] mt-1">
            {analysis.topCategory ? formatINR(analysis.topCategory[1]) : "₹০"}
          </p>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6B4C5A]">শীর্ষ ব্র্যান্ড (পুঁজি)</p>
          <p className="text-lg font-bold text-[#2A121E] mt-2 truncate">
            {analysis.topBrand ? analysis.topBrand[0] : "—"}
          </p>
          <p className="text-xs font-mono-num text-[#6B4C5A] mt-1">
            {analysis.topBrand ? formatINR(analysis.topBrand[1]) : "₹০"}
          </p>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6B4C5A]">দ্রুত বনাম ধীরগতির পুঁজি</p>
          <p className="text-base font-bold font-mono-num text-[#2A121E] mt-2">
            {formatINR(analysis.fastMovingCapital)}
          </p>
          <p className="text-xs text-[#6B4C5A] mt-1 tabular-nums">
            ধীরগতির পুঁজি: {formatINR(analysis.slowMovingCapital)}
          </p>
        </div>
      </section>

      {/* Auto AI Sales Velocity & Gross Margin Table */}
      <section className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-5 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[#8B0D47]">
              <Sparkles className="w-4 h-4" />
              <h2 className="text-base font-semibold text-[#6E0A37]">
                এআই বিক্রয় গতি ও গ্রস মার্জিন বিশ্লেষণ
              </h2>
            </div>
            <p className="text-xs text-[#6B4C5A] mt-1">
              কোন পণ্য মাসে কত পিস বিক্রি হচ্ছে এবং প্রতি পিসে কত টাকা ও কত % গ্রস মার্জিন থাকছে তা স্বয়ংক্রিয়ভাবে হিসাব হয়
            </p>
          </div>

          <button
            type="button"
            disabled={isAnalyzingVelocity || products.length === 0}
            onClick={handleRunAiVelocity}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#A31253] hover:brightness-110 disabled:opacity-60 rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAnalyzingVelocity ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>এআই বিশ্লেষণ করছে...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>এআই দিয়ে বিক্রির ডেটা আপডেট করুন</span>
              </>
            )}
          </button>
        </div>

        {velocityError && (
          <p className="text-xs font-medium text-[#9E1151]">{velocityError}</p>
        )}
        {velocityUpdated && (
          <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            <span>এআই সব পণ্যের মাসিক বিক্রির গতি ও চাহিদা সফলভাবে আপডেট করেছে!</span>
          </p>
        )}

        <div className="overflow-x-auto border border-[#E7D5BC] rounded-xl">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#FAF2E1] border-b border-[#E7D5BC] text-xs font-semibold text-[#5A2D41]">
                <th className="py-2.5 px-3.5">পণ্য ও ব্র্যান্ড</th>
                <th className="py-2.5 px-3.5">এআই চাহিদা মূল্যায়ন</th>
                <th className="py-2.5 px-3.5 text-right">মাসিক বিক্রি (AI)</th>
                <th className="py-2.5 px-3.5 text-right">প্রতি পিস লাভ</th>
                <th className="py-2.5 px-3.5 text-right">গ্রস মার্জিন</th>
                <th className="py-2.5 px-3.5 text-right">মাসিক সম্ভাব্য লাভ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F4EBD9]">
              {[...products]
                .sort((a, b) => b.monthlySalesVelocity - a.monthlySalesVelocity)
                .map((p) => {
                  const unitProfit = calcUnitProfit(p.buyingPrice, p.sellingPrice);
                  const grossMargin = calcGrossMarginPercent(
                    p.buyingPrice,
                    p.sellingPrice
                  );
                  const monthlyProfit = unitProfit * p.monthlySalesVelocity;

                  return (
                    <tr key={p.id} className="hover:bg-[#FCF8EE]/80">
                      <td className="py-2.5 px-3.5">
                        <p className="font-medium text-[#2A121E]">{p.name}</p>
                        <p className="text-xs text-[#6B4C5A]">
                          {p.brand} · {p.category} · স্টক {p.stock} পিস
                        </p>
                      </td>
                      <td className="py-2.5 px-3.5 text-xs text-[#5A2D41]">
                        {p.aiDemandNote ||
                          (p.monthlySalesVelocity >= 20
                            ? "দ্রুত বিক্রি হচ্ছে"
                            : p.monthlySalesVelocity >= 10
                            ? "নিয়মিত চাহিদা"
                            : "ধীরগতির বিক্রি")}
                        {p.soldThisMonth ? ` · বিক্রি এন্ট্রি ${p.soldThisMonth} পিস` : ""}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono-num font-semibold text-[#2A121E]">
                        {p.monthlySalesVelocity} পিস
                      </td>
                      <td
                        className={`py-2.5 px-3.5 text-right font-mono-num font-semibold ${
                          unitProfit >= 0 ? "text-emerald-700" : "text-[#9E1151]"
                        }`}
                      >
                        {unitProfit >= 0 ? "+" : ""}
                        {formatINR(unitProfit)}
                      </td>
                      <td
                        className={`py-2.5 px-3.5 text-right font-mono-num font-semibold ${
                          grossMargin >= 0 ? "text-emerald-700" : "text-[#9E1151]"
                        }`}
                      >
                        {grossMargin}%
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono-num font-semibold text-[#2A121E]">
                        {formatINR(monthlyProfit)}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Interactive Budget Reorder Planner */}
      <section className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-5 space-y-4 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[#8B0D47]">
              <Calculator className="w-4 h-4" />
              <h2 className="text-base font-semibold text-[#6E0A37]">
                স্মার্ট বাজেট রি-অর্ডার প্ল্যানার
              </h2>
            </div>
            <p className="text-xs text-[#6B4C5A] mt-1">
              আপনার হাতের বাজেট লিখুন — কম স্টক, দ্রুত বিক্রি ও বেশি লাভের ভিত্তিতে সেরা ক্রয় তালিকা তৈরি হবে।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[2000, 5000, 10000, 20000].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setBudgetInput(String(preset))}
                className={`px-3 py-1.5 min-h-[38px] text-xs font-mono-num font-medium rounded-lg border transition-colors cursor-pointer ${
                  Number(budgetInput) === preset
                    ? "bg-[#8B0D47] text-white border-[#8B0D47]"
                    : "bg-[#FAF2E1] text-[#5A2D41] border-[#E7D5BC] hover:bg-[#F3E5C8]"
                }`}
              >
                {formatINR(preset)}
              </button>
            ))}
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-mono-num text-[#6B4C5A]">
                ₹
              </span>
              <input
                type="number"
                min={0}
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                aria-label="বাজেটের পরিমাণ"
                className="w-36 pl-7 pr-3 py-2 min-h-[40px] text-sm font-mono-num font-semibold bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
              />
            </div>
          </div>
        </div>

        {budgetPlan.rows.length === 0 ? (
          <p className="text-sm text-[#6B4C5A] py-6 text-center border-t border-[#EFE3CE]">
            এই বাজেটে উপযুক্ত রি-অর্ডার পণ্য পাওয়া যায়নি। বাজেট বাড়িয়ে চেষ্টা করুন।
          </p>
        ) : (
          <>
            <div className="overflow-x-auto border border-[#E7D5BC] rounded-xl">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#FAF2E1] border-b border-[#E7D5BC] text-xs font-semibold text-[#5A2D41]">
                    <th className="py-2.5 px-3.5">পণ্য ও ব্র্যান্ড</th>
                    <th className="py-2.5 px-3.5">অগ্রাধিকারের কারণ</th>
                    <th className="py-2.5 px-3.5 text-right">অর্ডার পরিমাণ</th>
                    <th className="py-2.5 px-3.5 text-right">একক ক্রয়মূল্য</th>
                    <th className="py-2.5 px-3.5 text-right">মোট খরচ</th>
                    <th className="py-2.5 px-3.5 text-right">সম্ভাব্য লাভ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4EBD9]">
                  {budgetPlan.rows.map((row) => (
                    <tr key={row.product.id} className="hover:bg-[#FCF8EE]/80">
                      <td className="py-2.5 px-3.5">
                        <p className="font-medium text-[#2A121E]">
                          {row.product.name}
                        </p>
                        <p className="text-xs text-[#6B4C5A]">
                          {row.product.brand} · স্টক {row.product.stock} পিস
                        </p>
                      </td>
                      <td className="py-2.5 px-3.5 text-xs text-[#5A2D41]">
                        {row.reason}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono-num font-semibold text-[#2A121E]">
                        {row.orderQty} পিস
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono-num text-[#5A2D41]">
                        {formatINR(row.unitCost)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono-num font-semibold text-[#2A121E]">
                        {formatINR(row.totalCost)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono-num font-semibold text-emerald-700">
                        +{formatINR(row.expectedProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 text-xs text-[#5A2D41]">
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span>
                  মোট সম্ভাব্য খরচ:{" "}
                  <strong className="font-mono-num text-[#2A121E] text-sm">
                    {formatINR(budgetPlan.totalSpent)}
                  </strong>
                </span>
                <span>
                  হাতে অবশিষ্ট:{" "}
                  <strong className="font-mono-num text-[#5A2D41] text-sm">
                    {formatINR(budgetPlan.remaining)}
                  </strong>
                </span>
              </div>
              <span className="tabular-nums">
                এই মাল বিক্রি হলে আনুমানিক লাভ:{" "}
                <strong className="font-mono-num text-emerald-700 text-sm">
                  +{formatINR(budgetPlan.projectedProfit)}
                </strong>
              </span>
            </div>
          </>
        )}
      </section>

      {/* Urgent Reorder List */}
      <section className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#D49317]" />
            <div>
              <h2 className="text-base font-semibold text-[#6E0A37]">
                জরুরি রি-অর্ডার তালিকা
              </h2>
              <p className="text-xs text-[#6B4C5A]">
                ন্যূনতম স্টক সীমায় পৌঁছে যাওয়া বা তার নিচের পণ্যসমূহ
              </p>
            </div>
          </div>
          <div className="text-sm font-mono-num text-[#5A2D41]">
            মোট আনুমানিক রি-অর্ডার খরচ:{" "}
            <strong className="text-[#2A121E]">
              {formatINR(analysis.totalUrgentCost)}
            </strong>
          </div>
        </div>

        {analysis.urgentReorders.length === 0 ? (
          <div className="py-8 text-center text-[#6B4C5A] flex flex-col items-center gap-2">
            <CheckCircle2 className="w-6 h-6 text-emerald-600" />
            <p className="text-sm">অভিনন্দন! কোনো পণ্যের স্টক বিপদসীমায় নেই।</p>
          </div>
        ) : (
          <div className="divide-y divide-[#F4EBD9]">
            {analysis.urgentReorders.map(({ product, suggestedQty, estimatedCost }) => (
              <div
                key={product.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-[#2A121E]">
                    {product.name}
                  </p>
                  <p className="text-xs text-[#6B4C5A] mt-0.5 tabular-nums">
                    {product.brand} · {product.category} · বর্তমান স্টক{" "}
                    <strong className="text-[#B57810]">{product.stock} পিস</strong>{" "}
                    (সর্বনিম্ন {product.reorderThreshold}) · মাসিক বিক্রি{" "}
                    {product.monthlySalesVelocity}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="text-right tabular-nums">
                    <p className="text-xs text-[#6B4C5A]">প্রস্তাবিত অর্ডার</p>
                    <p className="text-sm font-bold font-mono-num text-[#2A121E]">
                      +{suggestedQty} পিস ({formatINR(estimatedCost)})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickRestock(product.id, suggestedQty)}
                    className="inline-flex items-center gap-1 px-3 py-2 min-h-[40px] text-xs font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#A31253] hover:brightness-110 rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>স্টক যোগ</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Top Price & High-Margin Star Products */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-4">
            <Award className="w-4 h-4 text-[#8B0D47]" />
            <div>
              <h2 className="text-base font-semibold text-[#6E0A37]">
                উচ্চ-মার্জিন স্টার পণ্য
              </h2>
              <p className="text-xs text-[#6B4C5A]">
                শতাংশ হিসেবে সবচেয়ে বেশি লাভজনক ৫টি পণ্য
              </p>
            </div>
          </div>

          <div className="divide-y divide-[#F4EBD9]">
            {analysis.highMarginStars.map(({ product, marginPct, unitProfit }, idx) => (
              <div
                key={product.id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#2A121E] truncate">
                    {idx + 1}. {product.name}
                  </p>
                  <p className="text-xs text-[#6B4C5A] mt-0.5 tabular-nums">
                    {product.brand} · ক্রয় {formatINR(product.buyingPrice)} · বিক্রয়{" "}
                    {formatINR(product.sellingPrice)}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold font-mono-num text-emerald-700">
                    {marginPct}% গ্রস মার্জিন
                  </p>
                  <p className="text-xs font-mono-num text-[#6B4C5A]">
                    প্রতি পিস +{formatINR(unitProfit)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-[#D49317]" />
            <div>
              <h2 className="text-base font-semibold text-[#6E0A37]">
                সর্বোচ্চ দামের প্রিমিয়াম পণ্য
              </h2>
              <p className="text-xs text-[#6B4C5A]">
                দোকানের সবচেয়ে বেশি মূল্যের ৫টি আইটেম
              </p>
            </div>
          </div>

          <div className="divide-y divide-[#F4EBD9]">
            {analysis.topPriced.map((product, idx) => (
              <div
                key={product.id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#2A121E] truncate">
                    {idx + 1}. {product.name}
                  </p>
                  <p className="text-xs text-[#6B4C5A] mt-0.5 tabular-nums">
                    {product.brand} · {product.category} · স্টক {product.stock} পিস
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold font-mono-num text-[#2A121E]">
                    {formatINR(product.sellingPrice)}
                  </p>
                  <p className="text-xs font-mono-num text-[#6B4C5A]">
                    মোট মূল্য {formatINR(product.sellingPrice * product.stock)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
