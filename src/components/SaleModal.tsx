import { useMemo, useState } from "react";
import { Minus, Plus, Search, X } from "lucide-react";
import { CustomerDue, Product } from "../types";
import { formatINR } from "../utils/formatters";

interface SaleModalProps {
  products: Product[];
  customerDues: CustomerDue[];
  initialProductId?: string;
  onClose: () => void;
  onSubmitSale: (payload: {
    productId: string;
    quantity: number;
    unitPrice: number;
    paymentMode: "cash" | "credit";
    customerName: string;
    phone: string;
    paidNow: number;
  }) => void;
}

export default function SaleModal({
  products,
  customerDues,
  initialProductId,
  onClose,
  onSubmitSale,
}: SaleModalProps) {
  const availableProducts = useMemo(
    () =>
      products
        .filter((p) => p.stock > 0)
        .sort((a, b) =>
          a.name.localeCompare(b.name, "en", { sensitivity: "base" })
        ),
    [products]
  );

  const availableCategories = useMemo(
    () =>
      Array.from(new Set(availableProducts.map((p) => p.category))).sort(
        (a, b) => a.localeCompare(b, "en", { sensitivity: "base" })
      ),
    [availableProducts]
  );

  const defaultProduct =
    availableProducts.find((p) => p.id === initialProductId) ||
    availableProducts[0] ||
    null;

  const [categoryFilter, setCategoryFilter] = useState<string>(
    initialProductId && defaultProduct ? defaultProduct.category : "all"
  );
  const [productSearch, setProductSearch] = useState<string>("");
  const [selectedProductId, setSelectedProductId] = useState<string>(
    defaultProduct?.id || ""
  );

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return availableProducts.filter((p) => {
      if (categoryFilter !== "all" && p.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [availableProducts, categoryFilter, productSearch]);

  const groupedByCategory = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of filteredProducts) {
      const arr = map.get(p.category) || [];
      arr.push(p);
      map.set(p.category, arr);
    }
    return Array.from(map.entries()).sort(([catA], [catB]) =>
      catA.localeCompare(catB, "en", { sensitivity: "base" })
    );
  }, [filteredProducts]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const [quantity, setQuantity] = useState<number>(1);
  const [unitPrice, setUnitPrice] = useState<string>(
    defaultProduct ? String(defaultProduct.sellingPrice) : "0"
  );
  const [paymentMode, setPaymentMode] = useState<"cash" | "credit">("cash");
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [paidNow, setPaidNow] = useState("0");

  const handleProductChange = (newId: string) => {
    setSelectedProductId(newId);
    const prod = products.find((p) => p.id === newId);
    if (prod) {
      setUnitPrice(String(prod.sellingPrice));
      setQuantity(1);
    }
  };

  const syncSelectionWithFilter = (nextCat: string, nextQuery: string) => {
    const q = nextQuery.trim().toLowerCase();
    const matches = availableProducts.filter((p) => {
      if (nextCat !== "all" && p.category !== nextCat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
    if (matches.length > 0 && !matches.some((m) => m.id === selectedProductId)) {
      handleProductChange(matches[0].id);
    }
  };

  const totalAmount = Math.max(
    0,
    Math.round((Number(unitPrice) || 0) * quantity)
  );
  const paidNowNum =
    paymentMode === "cash"
      ? totalAmount
      : Math.min(totalAmount, Math.max(0, Math.round(Number(paidNow) || 0)));
  const remainingDue = Math.max(0, totalAmount - paidNowNum);

  const handlePickExistingCustomer = (c: CustomerDue) => {
    setCustomerName(c.customerName);
    setPhone(c.phone);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || quantity <= 0 || quantity > selectedProduct.stock) {
      return;
    }
    if (paymentMode === "credit" && !customerName.trim()) {
      return;
    }

    onSubmitSale({
      productId: selectedProduct.id,
      quantity,
      unitPrice: Math.max(0, Math.round(Number(unitPrice) || 0)),
      paymentMode,
      customerName:
        paymentMode === "credit" ? customerName.trim() : "নগদ ক্রেতা",
      phone: paymentMode === "credit" ? phone.trim() : "",
      paidNow: paidNowNum,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#2A121E]/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-[#FFFEFA] w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[#E7D5BC] p-5 space-y-4 shadow-xl">
        <div className="flex items-center justify-between border-b border-[#EFE3CE] pb-3">
          <div>
            <h2 className="text-lg font-bold text-[#6E0A37]">বিক্রি এন্ট্রি</h2>
            <p className="text-xs text-[#6B4C5A] mt-0.5">
              নগদ বা বাকি বিক্রি নথিভুক্ত করুন — স্টক ও হিসাব স্বয়ংক্রিয়ভাবে আপডেট হবে
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-10 h-10 flex items-center justify-center text-[#6B4C5A] hover:bg-[#FAF2E1] rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {availableProducts.length === 0 ? (
          <div className="py-8 text-center text-sm text-[#6B4C5A]">
            বিক্রি করার মতো স্টকে কোনো পণ্য নেই। অনুগ্রহ করে আগে স্টক যোগ করুন।
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Category Filter & Search for Easy Finding */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                  ক্যাটাগরি অনুযায়ী ফিল্টার (A–Z)
                </label>
                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    const nextCat = e.target.value;
                    setCategoryFilter(nextCat);
                    syncSelectionWithFilter(nextCat, productSearch);
                  }}
                  className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                >
                  <option value="all">
                    সব ক্যাটাগরি ({availableProducts.length})
                  </option>
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                  প্রোডাক্ট খুঁজুন
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-[#8D6E7B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => {
                      const nextQ = e.target.value;
                      setProductSearch(nextQ);
                      syncSelectionWithFilter(categoryFilter, nextQ);
                    }}
                    placeholder="নাম বা ব্র্যান্ড..."
                    className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                পণ্য নির্বাচন করুন (A–Z) *
              </label>
              {groupedByCategory.length === 0 ? (
                <p className="text-xs text-[#9E1151] bg-[#FBF0F4] border border-[#EBC0D0] rounded-lg px-3.5 py-2.5">
                  এই ক্যাটাগরি বা নামে স্টকে কোনো পণ্য নেই।
                </p>
              ) : (
                <select
                  value={selectedProductId}
                  onChange={(e) => handleProductChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                >
                  {groupedByCategory.map(([cat, items]) => (
                    <optgroup key={cat} label={cat}>
                      {items.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.brand}) — স্টক: {p.stock} · {formatINR(p.sellingPrice)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                  পরিমাণ (সর্বোচ্চ {selectedProduct?.stock || 0})
                </label>
                <div className="flex items-center border border-[#DFC7A4] rounded-lg bg-[#FCF8EE] h-[44px]">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-11 h-full flex items-center justify-center text-[#5A2D41] hover:bg-[#F3E5C8] rounded-l-lg cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={selectedProduct?.stock || 1}
                    value={quantity}
                    onChange={(e) =>
                      setQuantity(
                        Math.max(
                          1,
                          Math.min(
                            selectedProduct?.stock || 1,
                            Math.round(Number(e.target.value) || 1)
                          )
                        )
                      )
                    }
                    className="w-full text-center text-sm font-mono-num font-bold text-[#2A121E] bg-transparent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity((q) =>
                        Math.min(selectedProduct?.stock || 1, q + 1)
                      )
                    }
                    className="w-11 h-full flex items-center justify-center text-[#5A2D41] hover:bg-[#F3E5C8] rounded-r-lg cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                  বিক্রয় দর (প্রতি পিস ₹)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono-num font-semibold bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                />
              </div>
            </div>

            {/* Total Summary Banner */}
            <div className="bg-gradient-to-r from-[#FDF7EA] to-[#FAF0DC] border border-[#E5C99B] rounded-xl px-4 py-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#5A2D41]">
                মোট বিলের পরিমাণ
              </span>
              <span className="text-xl font-bold font-mono-num text-[#6E0A37]">
                {formatINR(totalAmount)}
              </span>
            </div>

            {/* Payment Mode Segmented Control */}
            <div>
              <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                পেমেন্টের ধরন
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#FAF2E1] border border-[#EFE3CE] rounded-lg">
                <button
                  type="button"
                  onClick={() => setPaymentMode("cash")}
                  className={`py-2.5 min-h-[42px] text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    paymentMode === "cash"
                      ? "bg-[#FFFEFA] text-emerald-700 shadow-xs"
                      : "text-[#6B4C5A] hover:text-[#2A121E]"
                  }`}
                >
                  নগদ / পুরো টাকা
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode("credit")}
                  className={`py-2.5 min-h-[42px] text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    paymentMode === "credit"
                      ? "bg-[#FFFEFA] text-[#8B0D47] shadow-xs"
                      : "text-[#6B4C5A] hover:text-[#2A121E]"
                  }`}
                >
                  বাকি / আংশিক বাকি
                </button>
              </div>
            </div>

            {/* Credit / Partial Due Fields */}
            {paymentMode === "credit" && (
              <div className="bg-[#FBF0F4]/60 border border-[#EBC0D0] rounded-xl p-4 space-y-3.5">
                {customerDues.length > 0 && (
                  <div>
                    <p className="text-xs text-[#6B4C5A] mb-1.5">
                      আগের কাস্টমার থেকে বাছুন (ঐচ্ছিক):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {customerDues.slice(0, 5).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handlePickExistingCustomer(c)}
                          className="px-2.5 py-1 text-xs font-medium bg-[#FFFEFA] border border-[#DFC7A4] hover:border-[#8B0D47] rounded-md text-[#5A2D41] cursor-pointer"
                        >
                          {c.customerName}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                      কাস্টমারের নাম *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="যেমন: রীতা দত্ত"
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#FFFEFA] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                      ফোন নম্বর
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="98XXXXXXXX"
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono-num bg-[#FFFEFA] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                      এখন জমা দিলেন (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalAmount}
                      value={paidNow}
                      onChange={(e) => setPaidNow(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono-num font-semibold bg-[#FFFEFA] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                    />
                  </div>

                  <div className="bg-[#FFFEFA] border border-[#EBC0D0] rounded-lg px-3.5 py-2 min-h-[44px] flex flex-col justify-center">
                    <span className="text-[11px] text-[#6B4C5A]">
                      অবশিষ্ট বাকি থাকবে
                    </span>
                    <span className="text-base font-bold font-mono-num text-[#8B0D47]">
                      {formatINR(remainingDue)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 min-h-[44px] text-sm font-medium text-[#5A2D41] bg-[#FAF2E1] hover:bg-[#F3E5C8] rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#7A0C3E] via-[#9E1151] to-[#B5135B] hover:brightness-110 rounded-lg cursor-pointer"
              >
                বিক্রি সম্পন্ন করুন
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
