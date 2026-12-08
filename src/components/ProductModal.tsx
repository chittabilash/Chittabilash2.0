import { useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import { Product } from "../types";
import {
  calcGrossMarginPercent,
  calcUnitProfit,
  evaluateProductExpiry,
  formatINR,
} from "../utils/formatters";
import { fetchJsonSafe } from "../utils/safeFetchJson";

interface ProductModalProps {
  categories: string[];
  initialProduct?: Product | null;
  presetCategory?: string;
  autoFocusScanner?: boolean;
  onClose: () => void;
  onSave: (
    productData: Omit<Product, "id" | "updatedAt">,
    existingId?: string
  ) => void;
}

interface MarketplacePriceItem {
  platform: "Flipkart" | "Amazon" | "Meesho";
  priceRange: string;
  minPrice: number | null;
  maxPrice: number | null;
  note: string;
  url?: string;
}

interface MarketLookupResult {
  query: string;
  isLiveSearch?: boolean;
  platforms: MarketplacePriceItem[];
  suggestedSellingPrice: number | null;
  summaryBn: string;
  sources: Array<{ title: string; uri: string }>;
}

async function compressImageToBase64(
  file: File
): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const maxDim = 768;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas context unavailable"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
        resolve({ base64: dataUrl, mimeType: "image/jpeg" });
      };
      img.onerror = () => reject(new Error("ছবি পড়া যায়নি।"));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error("ফাইল লোড করতে সমস্যা হয়েছে।"));
    reader.readAsDataURL(file);
  });
}

export default function ProductModal({
  categories,
  initialProduct,
  presetCategory,
  autoFocusScanner = false,
  onClose,
  onSave,
}: ProductModalProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [categoryOptions, setCategoryOptions] = useState<string[]>(() =>
    [...categories].sort((a, b) =>
      a.localeCompare(b, "en", { sensitivity: "base" })
    )
  );
  const [category, setCategory] = useState<string>(
    initialProduct?.category || presetCategory || categories[0] || "Lipsticks"
  );
  const [customCatMode, setCustomCatMode] = useState(false);
  const [customCategoryInput, setCustomCategoryInput] = useState("");

  const [brand, setBrand] = useState(initialProduct?.brand || "");
  const [name, setName] = useState(initialProduct?.name || "");
  const [buyingPrice, setBuyingPrice] = useState(
    initialProduct ? String(initialProduct.buyingPrice) : ""
  );
  const [sellingPrice, setSellingPrice] = useState(
    initialProduct ? String(initialProduct.sellingPrice) : ""
  );
  const [stock, setStock] = useState(
    initialProduct ? String(initialProduct.stock) : "10"
  );
  const [reorderThreshold, setReorderThreshold] = useState(
    initialProduct ? String(initialProduct.reorderThreshold) : "5"
  );
  const [expiryDate, setExpiryDate] = useState(
    initialProduct?.expiryDate || ""
  );
  const [aiVelocity, setAiVelocity] = useState<number>(
    initialProduct?.monthlySalesVelocity ?? 15
  );

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanSuccessMsg, setScanSuccessMsg] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  // Online marketplace (Flipkart / Amazon / Meesho) AI price lookup state
  const [marketLoading, setMarketLoading] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [marketResult, setMarketResult] = useState<MarketLookupResult | null>(
    null
  );

  const numericBuying = Number(buyingPrice) || 0;
  const numericSelling = Number(sellingPrice) || 0;
  const numericStock = Math.max(0, Math.round(Number(stock) || 0));
  const unitProfit = calcUnitProfit(numericBuying, numericSelling);
  const grossMarginPct = calcGrossMarginPercent(numericBuying, numericSelling);

  const runMarketPriceLookup = async (override?: {
    productName?: string;
    brand?: string;
    category?: string;
  }) => {
    const targetName = (override?.productName ?? name).trim();
    const targetBrand = (override?.brand ?? brand).trim();
    const targetCat = (
      override?.category ??
      (customCatMode ? customCategoryInput : category)
    ).trim();

    if ([targetBrand, targetName].filter(Boolean).join(" ").length < 2) {
      setMarketError("অনলাইন দাম দেখতে অনুগ্রহ করে পণ্যের নাম বা ব্র্যান্ড লিখুন।");
      return;
    }

    setMarketLoading(true);
    setMarketError(null);
    try {
      const data = await fetchJsonSafe<MarketLookupResult>(
        "/api/market-price-lookup",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productName: targetName,
            brand: targetBrand,
            category: targetCat,
          }),
        },
        "অনলাইন দাম পাওয়া যায়নি।"
      );
      setMarketResult(data);
    } catch (err: unknown) {
      setMarketError(
        err instanceof Error
          ? err.message
          : "অনলাইন দাম খুঁজতে সমস্যা হয়েছে।"
      );
    } finally {
      setMarketLoading(false);
    }
  };

  const runScanRequest = async (base64: string, mimeType: string) => {
    setScanError(null);
    setScanSuccessMsg(null);
    setIsScanning(true);

    try {
      const data = await fetchJsonSafe<{
        category?: string;
        brand?: string;
        productName?: string;
        estimatedSellingPrice?: number;
        estimatedBuyingPrice?: number;
        estimatedMonthlySales?: number;
      }>(
        "/api/scan-product",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: base64,
            mimeType,
            categories: categoryOptions,
          }),
        },
        "স্ক্যান ব্যর্থ হয়েছে।"
      );

      const scannedCategory = data.category?.trim();
      if (scannedCategory) {
        if (!categoryOptions.includes(scannedCategory)) {
          setCategoryOptions((prev) =>
            [...prev, scannedCategory].sort((a, b) =>
              a.localeCompare(b, "en", { sensitivity: "base" })
            )
          );
        }
        setCategory(scannedCategory);
        setCustomCatMode(false);
      }
      if (data.brand) setBrand(data.brand);
      if (data.productName) setName(data.productName);
      if (
        typeof data.estimatedSellingPrice === "number" &&
        data.estimatedSellingPrice > 0
      ) {
        setSellingPrice(String(data.estimatedSellingPrice));
        const suggestedBuy =
          typeof data.estimatedBuyingPrice === "number" &&
          data.estimatedBuyingPrice > 0 &&
          data.estimatedBuyingPrice < data.estimatedSellingPrice
            ? data.estimatedBuyingPrice
            : Math.max(1, Math.round(data.estimatedSellingPrice * 0.75));
        setBuyingPrice(String(suggestedBuy));
      }
      if (
        typeof data.estimatedMonthlySales === "number" &&
        data.estimatedMonthlySales > 0
      ) {
        setAiVelocity(Math.round(data.estimatedMonthlySales));
      }

      setScanSuccessMsg("এআই ছবি থেকে তথ্য সফলভাবে পূরণ করেছে! যাচাই করে সেভ করুন।");

      if (data.productName || data.brand) {
        void runMarketPriceLookup({
          productName: String(data.productName || ""),
          brand: String(data.brand || ""),
          category: String(data.category || ""),
        });
      }
    } catch (err: unknown) {
      setScanError(
        err instanceof Error
          ? err.message
          : "ছবি বিশ্লেষণ করতে সমস্যা হয়েছে।"
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleImageSelected = async (file: File) => {
    setScanError(null);
    setScanSuccessMsg(null);
    setIsScanning(true);

    try {
      const { base64, mimeType } = await compressImageToBase64(file);
      setPreviewUrl(base64);
      await runScanRequest(base64, mimeType);
    } catch (err: unknown) {
      setIsScanning(false);
      setScanError(
        err instanceof Error
          ? err.message
          : "ছবি প্রসেস করতে সমস্যা হয়েছে।"
      );
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalCategory = customCatMode
      ? customCategoryInput.trim() || categoryOptions[0]
      : category;

    if (!brand.trim() || !name.trim()) return;

    onSave(
      {
        category: finalCategory,
        brand: brand.trim(),
        name: name.trim(),
        buyingPrice: Math.max(0, Number(buyingPrice) || 0),
        sellingPrice: Math.max(0, Number(sellingPrice) || 0),
        stock: Math.max(0, Math.round(Number(stock) || 0)),
        reorderThreshold: Math.max(
          0,
          Math.round(Number(reorderThreshold) || 0)
        ),
        monthlySalesVelocity: initialProduct
          ? initialProduct.monthlySalesVelocity
          : aiVelocity,
        expiryDate: expiryDate.trim() || undefined,
        soldThisMonth: initialProduct?.soldThisMonth,
        aiDemandNote: initialProduct?.aiDemandNote,
        lastSoldBy: initialProduct?.lastSoldBy,
      },
      initialProduct?.id
    );
  };

  const expiryPreview = evaluateProductExpiry(expiryDate);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-[#FFFEFA] w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[#E7D7C2] p-5 space-y-5 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#2A121E]">
              {initialProduct
                ? "পণ্য এডিট করুন"
                : autoFocusScanner
                ? "ফটো স্ক্যান (AI) ও নতুন পণ্য"
                : "নতুন পণ্য যোগ করুন"}
            </h2>
            <p className="text-xs text-[#6B4C5A] mt-0.5">
              ছবি তুলুন বা নাম লিখুন — AI তথ্য ও Flipkart/Amazon/Meesho দাম দেখাবে
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-10 h-10 flex items-center justify-center text-[#6B4C5A] hover:bg-[#FAF2E4] rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* AI Photo Scanner Section */}
        {!initialProduct && (
          <div className="bg-[#FAF4E8] border border-[#EAD8C0] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#8B0D47]">
                <Sparkles className="w-4 h-4 text-[#C68612]" />
                <span>এআই ফটো স্ক্যানার (Gemini Vision)</span>
              </div>
              {isScanning && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8B0D47]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>বিশ্লেষণ চলছে...</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isScanning}
                onClick={() => cameraInputRef.current?.click()}
                className="flex items-center justify-center gap-2 py-3 px-4 min-h-[46px] text-sm font-semibold text-white bg-[#8B0D47] hover:bg-[#700938] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>ক্যামেরা</span>
              </button>

              <button
                type="button"
                disabled={isScanning}
                onClick={() => galleryInputRef.current?.click()}
                className="flex items-center justify-center gap-2 py-3 px-4 min-h-[46px] text-sm font-semibold text-stone-800 bg-white border border-stone-300 hover:bg-stone-100 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <ImageIcon className="w-4 h-4" />
                <span>গ্যালারি</span>
              </button>
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImageSelected(f);
                e.target.value = "";
              }}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImageSelected(f);
                e.target.value = "";
              }}
            />

            {previewUrl && (
              <div className="flex items-center gap-3 pt-1">
                <img
                  src={previewUrl}
                  alt="স্ক্যান করা পণ্যের ছবি"
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 object-cover rounded-lg border border-stone-200 shrink-0"
                />
                <div className="min-w-0 flex-1 text-xs">
                  {isScanning && (
                    <p className="text-stone-700 font-medium">
                      পণ্যের মোড়ক, ব্র্যান্ড ও দাম পড়া হচ্ছে...
                    </p>
                  )}
                  {scanSuccessMsg && (
                    <p className="text-emerald-700 font-medium flex items-start gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{scanSuccessMsg}</span>
                    </p>
                  )}
                  {scanError && (
                    <div className="space-y-1.5">
                      <p className="text-rose-700 font-medium">{scanError}</p>
                      {!isScanning && (
                        <button
                          type="button"
                          onClick={() => runScanRequest(previewUrl, "image/jpeg")}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-rose-800 hover:underline cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>আবার চেষ্টা করুন</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {!previewUrl && scanError && (
              <p className="text-xs text-rose-700 font-medium">{scanError}</p>
            )}
          </div>
        )}

        {/* Product Details Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-stone-700">
                  ক্যাটাগরি *
                </label>
                <button
                  type="button"
                  onClick={() => setCustomCatMode((v) => !v)}
                  className="text-xs text-rose-800 hover:underline cursor-pointer"
                >
                  {customCatMode ? "তালিকা থেকে বাছুন" : "+ কাস্টম লিখুন"}
                </button>
              </div>
              {customCatMode ? (
                <input
                  type="text"
                  required
                  value={customCategoryInput}
                  onChange={(e) => setCustomCategoryInput(e.target.value)}
                  placeholder="নতুন ক্যাটাগরির নাম"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
                />
              ) : (
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
                >
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                ব্র্যান্ড / কোম্পানির নাম *
              </label>
              <input
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Lakmé, Classmate, Boroline"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4A2B39] mb-1.5">
              পণ্যের নাম (English) *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. 9 to 5 Matte Lipstick (Crimson Silk)"
              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#FAF5EC] border border-[#DFCBB3] rounded-lg focus:outline-none focus:border-[#8B0D47]"
            />
          </div>

          {/* AI E-Commerce Market Price Comparison (Flipkart, Amazon, Meesho) */}
          <div className="bg-[#FDF8EE] border border-[#E8D2AC] rounded-xl p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#7A0C3E]">
                <Globe className="w-4 h-4 text-[#C68612] shrink-0" />
                <span>অনলাইন দাম তুলনা (Flipkart · Amazon · Meesho)</span>
              </div>
              <button
                type="button"
                disabled={marketLoading || [brand, name].join("").trim().length < 2}
                onClick={() => void runMarketPriceLookup()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-white bg-[#9E1151] hover:bg-[#7A0C3E] disabled:opacity-45 rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                {marketLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>খোঁজা হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-[#F6D57A]" />
                    <span>অনলাইন দাম দেখুন (AI)</span>
                  </>
                )}
              </button>
            </div>

            {!marketResult && !marketLoading && !marketError && (
              <p className="text-xs text-[#6B4C5A] leading-relaxed">
                পণ্যের ব্র্যান্ড ও নাম লিখে বা ফটো স্ক্যান করে বোতামে চাপ দিলে Flipkart, Amazon ও Meesho-তে ওই পণ্যটির চলমান দাম দেখাবে।
              </p>
            )}

            {marketError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {marketError}
              </p>
            )}

            {marketResult && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {marketResult.platforms.map((item) => {
                    const accentStyle =
                      item.platform === "Flipkart"
                        ? "border-blue-200 bg-blue-50/60"
                        : item.platform === "Amazon"
                        ? "border-amber-200 bg-amber-50/70"
                        : "border-pink-200 bg-pink-50/60";
                    const titleColor =
                      item.platform === "Flipkart"
                        ? "text-blue-800"
                        : item.platform === "Amazon"
                        ? "text-amber-900"
                        : "text-pink-900";

                    return (
                      <div
                        key={item.platform}
                        className={`border rounded-lg p-2.5 flex flex-col justify-between gap-1 ${accentStyle}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-xs font-bold ${titleColor}`}>
                            {item.platform}
                          </span>
                          {item.url && (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`${item.platform} লিঙ্ক দেখুন`}
                              className="text-[#6B4C5A] hover:text-[#7A0C3E]"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <p className="text-sm font-bold font-mono-num text-[#2A121E]">
                          {item.priceRange}
                        </p>
                        {item.note && (
                          <p className="text-[11px] text-[#6B4C5A] leading-snug line-clamp-2">
                            {item.note}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {(marketResult.summaryBn || marketResult.suggestedSellingPrice) && (
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1 border-t border-[#EAD8C0]">
                    <p className="text-xs text-[#4A2B39] leading-relaxed">
                      {marketResult.summaryBn}
                    </p>
                    {marketResult.suggestedSellingPrice && (
                      <button
                        type="button"
                        onClick={() =>
                          setSellingPrice(String(marketResult.suggestedSellingPrice))
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-[#7A0C3E] bg-[#FBF0D2] hover:bg-[#F5E0A8] border border-[#D49317]/40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Tag className="w-3.5 h-3.5 text-[#B57810]" />
                        <span>
                          দোকানের দাম {formatINR(marketResult.suggestedSellingPrice)} বসান
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {marketResult.sources.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6B4C5A]">
                    <span>তথ্যসূত্র:</span>
                    {marketResult.sources.slice(0, 3).map((src) => (
                      <a
                        key={src.uri}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#8B0D47] hover:underline truncate max-w-[180px]"
                      >
                        <span className="truncate">{src.title}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    ))}
                  </div>
                ) : (
                  marketResult.isLiveSearch === false && (
                    <p className="text-[11px] text-[#6B4C5A]">
                      নোট: কার্ডের ডানদিকের লিঙ্কে ক্লিক করে সরাসরি Flipkart / Amazon / Meesho-তে লাইভ দাম যাচাই করতে পারবেন।
                    </p>
                  )
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                ক্রয়মূল্য (₹) *
              </label>
              <input
                type="number"
                min={0}
                required
                value={buyingPrice}
                onChange={(e) => setBuyingPrice(e.target.value)}
                placeholder="220"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono-num font-semibold bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                বিক্রয়মূল্য (₹) *
              </label>
              <input
                type="number"
                min={0}
                required
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="350"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono-num font-semibold bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                বর্তমান স্টক (পিস) *
              </label>
              <input
                type="number"
                min={0}
                required
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono-num font-semibold bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-stretch">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                ন্যূনতম স্টক সীমা (রি-অর্ডার)
              </label>
              <input
                type="number"
                min={0}
                required
                value={reorderThreshold}
                onChange={(e) => setReorderThreshold(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono-num bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
              />
            </div>

            <div className="bg-stone-50 border border-stone-200 rounded-lg px-3.5 py-2.5 flex flex-col justify-center">
              <div className="flex items-center justify-between text-xs text-stone-500">
                <span>লাভ ও গ্রস মার্জিন</span>
                {numericStock > 0 && numericSelling > 0 && (
                  <span className="font-mono-num">
                    মোট লাভ {formatINR(unitProfit * numericStock)}
                  </span>
                )}
              </div>
              {numericSelling <= 0 ? (
                <p className="text-xs text-stone-400 mt-1">
                  ক্রয় ও বিক্রয়মূল্য লিখলে লাভ দেখাবে
                </p>
              ) : (
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <span
                    className={`text-sm font-bold font-mono-num ${
                      unitProfit > 0
                        ? "text-emerald-700"
                        : unitProfit === 0
                        ? "text-amber-700"
                        : "text-rose-700"
                    }`}
                  >
                    {unitProfit >= 0 ? "+" : ""}
                    {formatINR(unitProfit)} / পিস
                  </span>
                  <span
                    className={`text-xs font-semibold font-mono-num ${
                      grossMarginPct > 0
                        ? "text-emerald-700"
                        : grossMarginPct === 0
                        ? "text-amber-700"
                        : "text-rose-700"
                    }`}
                  >
                    গ্রস মার্জিন {grossMarginPct}%
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Dedicated Optional Expiry Date Section */}
          <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="product-expiry-date"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-800"
              >
                <Calendar className="w-4 h-4 text-rose-800" />
                <span>এক্সপায়ারি ডেট (ঐচ্ছিক)</span>
              </label>
              {expiryDate ? (
                <button
                  type="button"
                  onClick={() => setExpiryDate("")}
                  className="text-xs font-medium text-stone-600 hover:text-rose-800 hover:underline cursor-pointer"
                >
                  তারিখ মুছুন
                </button>
              ) : (
                <span className="text-[11px] text-stone-500">
                  ম্যান্ডেটরি নয়
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <input
                id="product-expiry-date"
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full sm:w-56 px-3.5 py-2 min-h-[42px] text-sm font-mono-num bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-800/20 focus:border-rose-800"
              />
              <div className="text-xs text-stone-500 leading-relaxed">
                {!expiryDate ? (
                  <span>
                    প্রসাধনী, ক্রিম, পারফিউম বা মেয়াদযুক্ত পণ্যের জন্য মেয়াদ শেষ হওয়ার তারিখ সেট করুন (না দিলেও চলবে)।
                  </span>
                ) : expiryPreview.status === "expired" ? (
                  <span className="inline-flex items-center gap-1 font-medium text-rose-700">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>মেয়াদ উত্তীর্ণ ({expiryPreview.durationLabel})</span>
                  </span>
                ) : expiryPreview.isWithinSixMonthsOrExpired ? (
                  <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      ৬ মাসের মধ্যে এক্সপায়ারি অ্যালার্টে দেখাবে ({expiryPreview.durationLabel})
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>নিরাপদ মেয়াদ ({expiryPreview.durationLabel})</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 min-h-[44px] text-sm font-medium text-[#4A2B39] bg-[#F5EBDC] hover:bg-[#EADBC5] rounded-lg cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={isScanning}
              className="flex-1 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#B5135B] hover:from-[#640932] hover:to-[#980E4B] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {initialProduct ? "পরিবর্তন সেভ করুন" : "পণ্য যোগ করুন"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
