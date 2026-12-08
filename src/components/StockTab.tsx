import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Edit3,
  FolderPlus,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import { Product, SortOption } from "../types";
import {
  calcGrossMarginPercent,
  calcUnitProfit,
  evaluateProductExpiry,
  formatDateBn,
  formatINR,
} from "../utils/formatters";

interface StockTabProps {
  categories: string[];
  products: Product[];
  onAddCategory: (categoryName: string) => void;
  onAdjustStock: (productId: string, delta: number) => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onQuickSell: (productId: string) => void;
  onOpenNewProduct: (presetCategory?: string) => void;
}

export default function StockTab({
  categories,
  products,
  onAddCategory,
  onAdjustStock,
  onEditProduct,
  onDeleteProduct,
  onQuickSell,
  onOpenNewProduct,
}: StockTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortOption>("default");
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      const matchesCat =
        selectedCategory === "all" || p.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    switch (sortBy) {
      case "top_price":
        sorted.sort((a, b) => b.sellingPrice - a.sellingPrice);
        break;
      case "top_margin":
        sorted.sort(
          (a, b) =>
            calcGrossMarginPercent(b.buyingPrice, b.sellingPrice) -
            calcGrossMarginPercent(a.buyingPrice, a.sellingPrice)
        );
        break;
      case "low_stock":
        sorted.sort((a, b) => {
          const aRatio = a.stock / Math.max(a.reorderThreshold, 1);
          const bRatio = b.stock / Math.max(b.reorderThreshold, 1);
          return aRatio - bRatio;
        });
        break;
      case "most_invested":
        sorted.sort(
          (a, b) => b.buyingPrice * b.stock - a.buyingPrice * a.stock
        );
        break;
      case "expiry_soon":
        sorted.sort((a, b) => {
          if (!a.expiryDate && !b.expiryDate) {
            return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
          }
          if (!a.expiryDate) return 1;
          if (!b.expiryDate) return -1;
          return a.expiryDate.localeCompare(b.expiryDate);
        });
        break;
      default:
        sorted.sort((a, b) =>
          a.name.localeCompare(b.name, "en", { sensitivity: "base" })
        );
        break;
    }
    return sorted;
  }, [products, searchQuery, selectedCategory, sortBy]);

  // Group by Category (sorted A to Z), then inside each Category group by Brand/Company (A to Z)
  const categoryGroups = useMemo(() => {
    const catMap = new Map<string, Product[]>();
    for (const p of filteredAndSorted) {
      const existing = catMap.get(p.category) || [];
      existing.push(p);
      catMap.set(p.category, existing);
    }

    const orderedKeys = Array.from(catMap.keys()).sort((a, b) =>
      a.localeCompare(b, "en", { sensitivity: "base" })
    );

    return orderedKeys.map((cat) => {
      const items = catMap.get(cat) || [];
      const totalInvestment = items.reduce(
        (sum, p) => sum + p.buyingPrice * p.stock,
        0
      );
      const totalRetail = items.reduce(
        (sum, p) => sum + p.sellingPrice * p.stock,
        0
      );
      const totalUnits = items.reduce((sum, p) => sum + p.stock, 0);
      const lowStockCount = items.filter(
        (p) => p.stock <= p.reorderThreshold
      ).length;

      const brandMap = new Map<string, Product[]>();
      for (const item of items) {
        const brandKey = item.brand.trim() || "Other Brand";
        const bList = brandMap.get(brandKey) || [];
        bList.push(item);
        brandMap.set(brandKey, bList);
      }

      const brands = Array.from(brandMap.entries())
        .sort(([brandA], [brandB]) =>
          brandA.localeCompare(brandB, "en", { sensitivity: "base" })
        )
        .map(([brand, brandItems]) => ({
          brand,
          items: brandItems,
          brandInvestment: brandItems.reduce(
            (sum, p) => sum + p.buyingPrice * p.stock,
            0
          ),
        }));

      return {
        category: cat,
        items,
        brands,
        totalInvestment,
        totalRetail,
        totalUnits,
        lowStockCount,
      };
    });
  }, [filteredAndSorted, categories]);

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    onAddCategory(trimmed);
    setNewCategoryName("");
    setShowAddCategory(false);
    setSelectedCategory(trimmed);
  };

  return (
    <div className="space-y-5">
      {/* Search, Filter, Sort & Custom Category Toolbar */}
      <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#8D6E7B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="নাম বা ক্যাটাগরি দিয়ে পণ্য খুঁজুন"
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

          <div className="flex flex-wrap sm:flex-nowrap gap-2.5">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="ক্যাটাগরি ফিল্টার"
              className="px-3.5 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#E7D5BC] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
            >
              <option value="all">সব ক্যাটাগরি ({products.length})</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="সাজানোর ধরন"
              className="px-3.5 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#E7D5BC] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
            >
              <option value="default">সাজান: ডিফল্ট</option>
              <option value="top_price">সর্বোচ্চ দাম</option>
              <option value="top_margin">সর্বোচ্চ মার্জিন (%)</option>
              <option value="low_stock">কম স্টক আগে</option>
              <option value="most_invested">সর্বাধিক বিনিয়োগ</option>
              <option value="expiry_soon">এক্সপায়ারি আগে</option>
            </select>

            <button
              type="button"
              onClick={() => setShowAddCategory((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-medium text-[#5A2D41] bg-[#FAF2E1] hover:bg-[#F3E5C8] border border-[#E5C99B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderPlus className="w-4 h-4 text-[#8B0D47]" />
              <span>কাস্টম ক্যাটাগরি</span>
            </button>
          </div>
        </div>

        {(searchQuery.trim() !== "" || selectedCategory !== "all") && (
          <div className="flex items-center justify-between text-xs text-[#6B4C5A] pt-1 border-t border-[#EFE3CE]">
            <span className="tabular-nums">
              খুঁজে পাওয়া গেছে: <strong className="text-[#2A121E]">{filteredAndSorted.length}টি পণ্য</strong>
              {searchQuery.trim() ? ` · "${searchQuery.trim()}"` : ""}
              {selectedCategory !== "all" ? ` · ${selectedCategory}` : ""}
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("all");
              }}
              className="text-[#8B0D47] font-medium hover:underline cursor-pointer"
            >
              ফিল্টার রিসেট
            </button>
          </div>
        )}

        {showAddCategory && (
          <form
            onSubmit={handleCreateCategory}
            className="pt-3 border-t border-[#EFE3CE] flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="নতুন ক্যাটাগরির নাম লিখুন (যেমন: হেয়ার অ্যাক্সেসরিজ)"
              className="flex-1 px-3.5 py-2 min-h-[42px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
              autoFocus
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#A31253] hover:brightness-110 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                ক্যাটাগরি যোগ করুন
              </button>
              <button
                type="button"
                onClick={() => setShowAddCategory(false)}
                className="px-3.5 py-2 min-h-[42px] text-xs font-medium text-[#6B4C5A] hover:bg-[#FAF2E1] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                বাতিল
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Category Grouped View */}
      {categoryGroups.length === 0 ? (
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-10 text-center">
          <p className="text-base font-medium text-[#2A121E]">
            কোনো পণ্য খুঁজে পাওয়া যায়নি
          </p>
          <p className="text-sm text-[#6B4C5A] mt-1">
            খোঁজার শব্দ পরিবর্তন করুন অথবা এই ক্যাটাগরিতে নতুন পণ্য যোগ করুন।
          </p>
          <button
            type="button"
            onClick={() =>
              onOpenNewProduct(
                selectedCategory !== "all" ? selectedCategory : undefined
              )
            }
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#A31253] hover:brightness-110 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন পণ্য যোগ করুন</span>
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {categoryGroups.map((group) => (
            <section
              key={group.category}
              className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl overflow-hidden shadow-xs"
            >
              {/* Category Header */}
              <div className="px-5 py-4 bg-gradient-to-r from-[#FDF7EA] to-[#FAF0DC] border-b border-[#E7D5BC] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-lg font-semibold text-[#6E0A37]">
                      {group.category}
                    </h2>
                    {group.lowStockCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B57810]">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{group.lowStockCount}টি কম স্টক</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#6B4C5A] mt-0.5 tabular-nums">
                    {group.items.length}টি পণ্য · {group.brands.length}টি কোম্পানি · মোট{" "}
                    {group.totalUnits} পিস
                  </p>
                </div>

                <div className="flex items-center gap-5 sm:text-right">
                  <div>
                    <p className="text-xs text-[#6B4C5A]">ক্যাটাগরি বিনিয়োগ</p>
                    <p className="text-base font-bold font-mono-num text-[#2A121E]">
                      {formatINR(group.totalInvestment)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6B4C5A]">বিক্রয় মূল্য</p>
                    <p className="text-base font-semibold font-mono-num text-emerald-700">
                      {formatINR(group.totalRetail)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Company / Brand Subgroups inside Category */}
              <div className="divide-y divide-[#EFE3CE]">
                {group.brands.map((brandGroup) => (
                  <div key={brandGroup.brand} className="px-5 py-3.5">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-xs font-semibold text-[#8B0D47] tracking-wide">
                        ব্র্যান্ড: {brandGroup.brand}
                      </h3>
                      <span className="text-xs font-mono-num text-[#6B4C5A]">
                        বিনিয়োগ {formatINR(brandGroup.brandInvestment)}
                      </span>
                    </div>

                    <div className="divide-y divide-[#F4EBD9]">
                      {brandGroup.items.map((item) => {
                        const grossMarginPct = calcGrossMarginPercent(
                          item.buyingPrice,
                          item.sellingPrice
                        );
                        const unitProfit = calcUnitProfit(
                          item.buyingPrice,
                          item.sellingPrice
                        );
                        const isLow = item.stock <= item.reorderThreshold;
                        const itemInv = item.buyingPrice * item.stock;
                        const expiryInfo = evaluateProductExpiry(item.expiryDate);

                        return (
                          <div
                            key={item.id}
                            className="py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-semibold text-[#2A121E]">
                                  {item.name}
                                  {item.lastSoldBy && (
                                    <span
                                      title="সর্বশেষ বিক্রেতা"
                                      className="text-xs font-normal text-[#8D6E7B] ml-1.5"
                                    >
                                      ({item.lastSoldBy})
                                    </span>
                                  )}
                                </p>
                                {isLow && (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B57810]">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    <span>কম স্টক</span>
                                  </span>
                                )}
                                {expiryInfo.status === "expired" && (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#9E1151]">
                                    <Calendar className="w-3.5 h-3.5" />
                                    <span>মেয়াদ শেষ</span>
                                  </span>
                                )}
                                {(expiryInfo.status === "critical" ||
                                  expiryInfo.status === "soon") && (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B57810]">
                                    <Calendar className="w-3.5 h-3.5" />
                                    <span>{expiryInfo.durationLabel}</span>
                                  </span>
                                )}
                              </div>

                              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6B4C5A] tabular-nums">
                                <span>
                                  ক্রয়{" "}
                                  <strong className="font-mono-num text-[#3E222E]">
                                    {formatINR(item.buyingPrice)}
                                  </strong>
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  বিক্রয়{" "}
                                  <strong className="font-mono-num text-[#2A121E]">
                                    {formatINR(item.sellingPrice)}
                                  </strong>
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-700 font-medium">
                                  লাভ {formatINR(unitProfit)} ({grossMarginPct}% গ্রস মার্জিন)
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>বিনিয়োগ {formatINR(itemInv)}</span>
                                <span aria-hidden="true">·</span>
                                <span>সর্বনিম্ন {item.reorderThreshold}</span>
                                {item.expiryDate && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span
                                      className={
                                        expiryInfo.status === "expired"
                                          ? "text-[#9E1151] font-medium"
                                          : expiryInfo.isWithinSixMonthsOrExpired
                                          ? "text-[#B57810] font-medium"
                                          : "text-[#6B4C5A]"
                                      }
                                    >
                                      মেয়াদ {formatDateBn(item.expiryDate)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Quick Stock Controls & Row Actions */}
                            <div className="flex items-center justify-between md:justify-end gap-2 shrink-0">
                              <div className="inline-flex items-center border border-[#E7D5BC] rounded-lg bg-[#FCF8EE]">
                                <button
                                  type="button"
                                  onClick={() => onAdjustStock(item.id, -1)}
                                  disabled={item.stock <= 0}
                                  aria-label="স্টক কমান"
                                  className="w-10 h-10 flex items-center justify-center text-[#5A2D41] hover:bg-[#F3E5C8] disabled:opacity-40 rounded-l-lg transition-colors cursor-pointer"
                                >
                                  <Minus className="w-4 h-4" />
                                </button>
                                <span
                                  className={`min-w-[3.25rem] text-center text-sm font-bold font-mono-num px-1.5 ${
                                    isLow ? "text-[#B57810]" : "text-[#2A121E]"
                                  }`}
                                >
                                  {item.stock} পিস
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onAdjustStock(item.id, 1)}
                                  aria-label="স্টক বাড়ান"
                                  className="w-10 h-10 flex items-center justify-center text-[#5A2D41] hover:bg-[#F3E5C8] rounded-r-lg transition-colors cursor-pointer"
                                >
                                  <Plus className="w-4 h-4" />
                                </button>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onQuickSell(item.id)}
                                  disabled={item.stock <= 0}
                                  title="বিক্রি করুন"
                                  className="inline-flex items-center gap-1 px-2.5 h-10 text-xs font-medium text-[#8B0D47] bg-[#FBF0F4] hover:bg-[#F7DCE6] border border-[#EBC0D0] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <ShoppingBag className="w-3.5 h-3.5" />
                                  <span>বিক্রি</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onEditProduct(item)}
                                  aria-label="এডিট করুন"
                                  title="এডিট"
                                  className="w-10 h-10 flex items-center justify-center text-[#6B4C5A] hover:text-[#2A121E] hover:bg-[#FAF2E1] rounded-lg transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>

                                {confirmDeleteId === item.id ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeleteProduct(item.id);
                                      setConfirmDeleteId(null);
                                    }}
                                    className="px-2.5 h-10 text-xs font-semibold text-white bg-[#8B0D47] hover:bg-[#6E0A37] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    মুছুন?
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(item.id)}
                                    aria-label="মুছে ফেলুন"
                                    title="মুছে ফেলুন"
                                    className="w-10 h-10 flex items-center justify-center text-[#8D6E7B] hover:text-[#8B0D47] hover:bg-[#FBF0F4] rounded-lg transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
