import { useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  Package,
  Search,
  ShoppingBag,
  X,
} from "lucide-react";
import { Product } from "../types";
import {
  evaluateProductExpiry,
  ExpiryEvaluation,
  formatDateBn,
  formatINR,
} from "../utils/formatters";

interface ExpiryAlertsTabProps {
  products: Product[];
  onEditProduct: (product: Product) => void;
  onQuickSell: (productId: string) => void;
  onNavigateStock: () => void;
}

type ExpiryFilter = "alerts" | "expired" | "six_months" | "all_dated";

interface EvaluatedItem {
  product: Product;
  evalInfo: ExpiryEvaluation;
  stockValue: number;
}

export default function ExpiryAlertsTab({
  products,
  onEditProduct,
  onQuickSell,
  onNavigateStock,
}: ExpiryAlertsTabProps) {
  const [filterMode, setFilterMode] = useState<ExpiryFilter>("alerts");
  const [searchQuery, setSearchQuery] = useState("");

  const {
    expiredItems,
    sixMonthItems,
    alertItems,
    allDatedItems,
    expiredValue,
    sixMonthValue,
    totalRiskValue,
    totalRiskUnits,
  } = useMemo(() => {
    const expired: EvaluatedItem[] = [];
    const sixMonths: EvaluatedItem[] = [];
    const allDated: EvaluatedItem[] = [];

    for (const product of products) {
      const evalInfo = evaluateProductExpiry(product.expiryDate);
      if (evalInfo.status === "none") continue;

      const entry: EvaluatedItem = {
        product,
        evalInfo,
        stockValue: product.buyingPrice * product.stock,
      };
      allDated.push(entry);

      if (evalInfo.status === "expired") {
        expired.push(entry);
      } else if (evalInfo.status === "critical" || evalInfo.status === "soon") {
        sixMonths.push(entry);
      }
    }

    const bySoonest = (a: EvaluatedItem, b: EvaluatedItem) =>
      (a.evalInfo.daysRemaining ?? 0) - (b.evalInfo.daysRemaining ?? 0);

    expired.sort(bySoonest);
    sixMonths.sort(bySoonest);
    allDated.sort(bySoonest);

    const alerts = [...expired, ...sixMonths].sort(bySoonest);
    const expVal = expired.reduce((sum, item) => sum + item.stockValue, 0);
    const sixVal = sixMonths.reduce((sum, item) => sum + item.stockValue, 0);
    const riskUnits = alerts.reduce((sum, item) => sum + item.product.stock, 0);

    return {
      expiredItems: expired,
      sixMonthItems: sixMonths,
      alertItems: alerts,
      allDatedItems: allDated,
      expiredValue: expVal,
      sixMonthValue: sixVal,
      totalRiskValue: expVal + sixVal,
      totalRiskUnits: riskUnits,
    };
  }, [products]);

  const visibleItems = useMemo(() => {
    const baseList =
      filterMode === "expired"
        ? expiredItems
        : filterMode === "six_months"
        ? sixMonthItems
        : filterMode === "all_dated"
        ? allDatedItems
        : alertItems;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return baseList;
    return baseList.filter(
      ({ product }) =>
        product.name.toLowerCase().includes(q) ||
        product.brand.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q)
    );
  }, [
    filterMode,
    searchQuery,
    expiredItems,
    sixMonthItems,
    allDatedItems,
    alertItems,
  ]);

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 flex flex-col justify-between shadow-xs">
          <div className="flex items-center justify-between text-[#6B4C5A] text-xs font-medium">
            <span>মেয়াদোত্তীর্ণ পণ্য</span>
            <AlertOctagon
              className={`w-4 h-4 ${
                expiredItems.length > 0 ? "text-[#8B0D47]" : "text-[#8D6E7B]"
              }`}
            />
          </div>
          <div className="mt-2.5">
            <p
              className={`text-2xl font-bold font-mono-num ${
                expiredItems.length > 0 ? "text-[#8B0D47]" : "text-[#2A121E]"
              }`}
            >
              {expiredItems.length}টি পণ্য
            </p>
            <p className="text-xs text-[#6B4C5A] mt-1 tabular-nums">
              স্টক মূল্য {formatINR(expiredValue)}
            </p>
          </div>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 flex flex-col justify-between shadow-xs">
          <div className="flex items-center justify-between text-[#6B4C5A] text-xs font-medium">
            <span>৬ মাসের মধ্যে এক্সপায়ারি</span>
            <CalendarClock
              className={`w-4 h-4 ${
                sixMonthItems.length > 0 ? "text-[#B57810]" : "text-[#8D6E7B]"
              }`}
            />
          </div>
          <div className="mt-2.5">
            <p
              className={`text-2xl font-bold font-mono-num ${
                sixMonthItems.length > 0 ? "text-[#B57810]" : "text-[#2A121E]"
              }`}
            >
              {sixMonthItems.length}টি পণ্য
            </p>
            <p className="text-xs text-[#6B4C5A] mt-1 tabular-nums">
              স্টক মূল্য {formatINR(sixMonthValue)}
            </p>
          </div>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 flex flex-col justify-between shadow-xs">
          <div className="flex items-center justify-between text-[#6B4C5A] text-xs font-medium">
            <span>ঝুঁকিপূর্ণ স্টক পুঁজি</span>
            <AlertTriangle className="w-4 h-4 text-[#D49317]" />
          </div>
          <div className="mt-2.5">
            <p className="text-2xl font-bold font-mono-num text-[#2A121E]">
              {formatINR(totalRiskValue)}
            </p>
            <p className="text-xs text-[#6B4C5A] mt-1 tabular-nums">
              মোট {totalRiskUnits} পিস দ্রুত বিক্রিযোগ্য
            </p>
          </div>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 flex flex-col justify-between shadow-xs">
          <div className="flex items-center justify-between text-[#6B4C5A] text-xs font-medium">
            <span>মেয়াদ সেট করা পণ্য</span>
            <Package className="w-4 h-4 text-[#8B0D47]" />
          </div>
          <div className="mt-2.5">
            <p className="text-2xl font-bold font-mono-num text-[#2A121E]">
              {allDatedItems.length} / {products.length}
            </p>
            <p className="text-xs text-[#6B4C5A] mt-1">
              যেকোনো পণ্যে এডিট করে মেয়াদ যোগ করুন
            </p>
          </div>
        </div>
      </section>

      {/* Search & Filter Controls */}
      <section className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#8D6E7B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="অ্যালার্ট তালিকায় পণ্য খুঁজুন"
              placeholder="পণ্যের নাম, ব্র্যান্ড বা ক্যাটাগরি দিয়ে খুঁজুন..."
              className="w-full pl-10 pr-10 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#E7D5BC] rounded-lg text-[#2A121E] focus:outline-none focus:ring-2 focus:ring-[#8B0D47]/20 focus:border-[#8B0D47]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="সার্চ মুছুন"
                className="w-8 h-8 flex items-center justify-center text-[#8D6E7B] hover:text-[#2A121E] rounded-md absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div
            className="flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 bg-[#FAF2E1] border border-[#EFE3CE] rounded-lg overflow-x-auto"
            role="tablist"
            aria-label="এক্সপায়ারি ফিল্টার"
          >
            <button
              type="button"
              onClick={() => setFilterMode("alerts")}
              className={`px-3 py-2 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterMode === "alerts"
                  ? "bg-[#FFFEFA] text-[#8B0D47] font-semibold shadow-xs"
                  : "text-[#6B4C5A] hover:text-[#2A121E]"
              }`}
            >
              সব অ্যালার্ট ({alertItems.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("six_months")}
              className={`px-3 py-2 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterMode === "six_months"
                  ? "bg-[#FFFEFA] text-[#B57810] font-semibold shadow-xs"
                  : "text-[#6B4C5A] hover:text-[#2A121E]"
              }`}
            >
              ৬ মাসের মধ্যে ({sixMonthItems.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("expired")}
              className={`px-3 py-2 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterMode === "expired"
                  ? "bg-[#FFFEFA] text-[#9E1151] font-semibold shadow-xs"
                  : "text-[#6B4C5A] hover:text-[#2A121E]"
              }`}
            >
              মেয়াদোত্তীর্ণ ({expiredItems.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("all_dated")}
              className={`px-3 py-2 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterMode === "all_dated"
                  ? "bg-[#FFFEFA] text-[#2A121E] font-semibold shadow-xs"
                  : "text-[#6B4C5A] hover:text-[#2A121E]"
              }`}
            >
              সব মেয়াদযুক্ত ({allDatedItems.length})
            </button>
          </div>
        </div>
      </section>

      {/* Alert List */}
      <section className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-gradient-to-r from-[#FDF7EA] to-[#FAF0DC] border-b border-[#E7D5BC] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#6E0A37]">
              {filterMode === "expired"
                ? "মেয়াদোত্তীর্ণ পণ্যের তালিকা"
                : filterMode === "six_months"
                ? "আগামী ৬ মাসের মধ্যে মেয়াদ শেষ হবে"
                : filterMode === "all_dated"
                ? "এক্সপায়ারি ডেট সেট করা সমস্ত পণ্য"
                : "নিয়ারবাই এক্সপায়ারি ও মেয়াদোত্তীর্ণ অ্যালার্ট তালিকা"}
            </h2>
            <p className="text-xs text-[#6B4C5A] mt-0.5">
              যেসব পণ্যের মেয়াদ শেষ হয়ে গেছে বা আগামী ৬ মাসের মধ্যে শেষ হবে সেগুলো আগে দেখানো হয়েছে
            </p>
          </div>
          <span className="text-xs font-mono-num text-[#6B4C5A] whitespace-nowrap shrink-0">
            মোট {visibleItems.length}টি পণ্য
          </span>
        </div>

        {visibleItems.length === 0 ? (
          <div className="p-10 text-center space-y-2.5">
            <p className="text-base font-medium text-[#2A121E]">
              {allDatedItems.length === 0
                ? "এখনও কোনো পণ্যে এক্সপায়ারি ডেট সেট করা হয়নি"
                : searchQuery.trim()
                ? "খোঁজা অনুযায়ী কোনো পণ্য পাওয়া যায়নি"
                : "এই তালিকায় কোনো সতর্কতামূলক পণ্য নেই"}
            </p>
            <p className="text-sm text-[#6B4C5A] max-w-md mx-auto">
              {allDatedItems.length === 0
                ? "নতুন পণ্য যোগ করার সময় বা স্টক ট্যাব থেকে পণ্য এডিট করে ঐচ্ছিকভাবে এক্সপায়ারি ডেট দিলে ৬ মাসের মধ্যে মেয়াদ শেষ হওয়া পণ্য এখানে স্বয়ংক্রিয়ভাবে দেখাবে।"
                : "অন্যান্য ফিল্টার দেখুন অথবা স্টক ট্যাবে গিয়ে পণ্যের মেয়াদ আপডেট করুন।"}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onNavigateStock}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#A31253] hover:brightness-110 rounded-lg cursor-pointer"
              >
                <Package className="w-4 h-4" />
                <span>ক্যাটাগরি ও স্টক দেখুন</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[#F4EBD9]">
            {visibleItems.map(({ product, evalInfo, stockValue }) => {
              const isExpired = evalInfo.status === "expired";
              const isCritical = evalInfo.status === "critical";
              const isSoon = evalInfo.status === "soon";

              return (
                <div
                  key={product.id}
                  className="px-5 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 hover:bg-[#FCF8EE]/80 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <p className="text-sm font-semibold text-[#2A121E]">
                        {product.name}
                      </p>

                      {isExpired && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#9E1151]">
                          <AlertOctagon className="w-3.5 h-3.5" />
                          <span>মেয়াদ উত্তীর্ণ</span>
                        </span>
                      )}
                      {isCritical && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B57810]">
                          <Clock className="w-3.5 h-3.5" />
                          <span>৩০ দিনের মধ্যে শেষ</span>
                        </span>
                      )}
                      {isSoon && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B57810]">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>৬ মাসের মধ্যে শেষ</span>
                        </span>
                      )}
                      {!isExpired && !isCritical && !isSoon && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>নিরাপদ মেয়াদ</span>
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6B4C5A] tabular-nums">
                      <span>{product.brand}</span>
                      <span aria-hidden="true">·</span>
                      <span>{product.category}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          isExpired
                            ? "font-semibold text-[#9E1151]"
                            : isCritical || isSoon
                            ? "font-semibold text-[#B57810]"
                            : "text-[#3E222E] font-medium"
                        }
                      >
                        এক্সপায়ারি: {formatDateBn(product.expiryDate || "")} ({evalInfo.durationLabel})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        স্টক{" "}
                        <strong className="font-mono-num text-[#2A121E]">
                          {product.stock} পিস
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>পুঁজি {formatINR(stockValue)}</span>
                      <span aria-hidden="true">·</span>
                      <span>বিক্রয় {formatINR(product.sellingPrice)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onQuickSell(product.id)}
                      disabled={product.stock <= 0}
                      className="inline-flex items-center gap-1.5 px-3 h-10 text-xs font-medium text-[#8B0D47] bg-[#FBF0F4] hover:bg-[#F7DCE6] border border-[#EBC0D0] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>বিক্রি</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditProduct(product)}
                      className="inline-flex items-center gap-1.5 px-3 h-10 text-xs font-medium text-[#5A2D41] bg-[#FAF2E1] hover:bg-[#F3E5C8] border border-[#E5C99B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>তারিখ এডিট</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
