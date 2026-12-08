import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { LedgerEntry, LedgerEntryType } from "../types";
import { formatDateTimeBn, formatINR } from "../utils/formatters";

interface LedgerTabProps {
  ledgerEntries: LedgerEntry[];
  onAddExpense: (
    title: string,
    category: string,
    amount: number,
    note: string
  ) => void;
  onDeleteLedgerEntry: (id: string) => void;
}

const EXPENSE_CATEGORIES = [
  "দোকান ভাড়া",
  "বিদ্যুৎ বিল",
  "প্যাকেজিং ও ব্যাগ",
  "যাতায়াত / পরিবহন",
  "কর্মচারী বেতন",
  "দোকান খরচ",
];

export default function LedgerTab({
  ledgerEntries,
  onAddExpense,
  onDeleteLedgerEntry,
}: LedgerTabProps) {
  const [filterType, setFilterType] = useState<"all" | LedgerEntryType>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showExpenseModal, setShowExpenseModal] = useState(false);

  const [expTitle, setExpTitle] = useState("");
  const [expCategory, setExpCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [expAmount, setExpAmount] = useState("");
  const [expNote, setExpNote] = useState("");

  const totals = useMemo(() => {
    let cashSales = 0;
    let dueCollections = 0;
    let expenses = 0;
    let realizedCost = 0;

    for (const item of ledgerEntries) {
      if (item.type === "cash_sale") {
        cashSales += item.amount;
        realizedCost += item.realizedCost;
      } else if (item.type === "due_collection") {
        dueCollections += item.amount;
        realizedCost += item.realizedCost;
      } else if (item.type === "expense") {
        expenses += item.amount;
      }
    }

    const totalCashIn = cashSales + dueCollections;
    const netCashBalance = totalCashIn - expenses;
    const netRealizedProfit = totalCashIn - realizedCost - expenses;

    return {
      cashSales,
      dueCollections,
      expenses,
      realizedCost,
      netCashBalance,
      netRealizedProfit,
    };
  }, [ledgerEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ledgerEntries
      .filter((e) => (filterType === "all" ? true : e.type === filterType))
      .filter((e) => {
        if (!q) return true;
        return (
          e.title.toLowerCase().includes(q) ||
          e.partyOrCategory.toLowerCase().includes(q) ||
          (e.note || "").toLowerCase().includes(q) ||
          (e.soldBy || "").toLowerCase().includes(q)
        );
      });
  }, [ledgerEntries, filterType, searchQuery]);

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(expAmount) || 0);
    if (!expTitle.trim() || amt <= 0) return;
    onAddExpense(expTitle.trim(), expCategory, amt, expNote.trim());
    setExpTitle("");
    setExpAmount("");
    setExpNote("");
    setShowExpenseModal(false);
  };

  return (
    <div className="space-y-5">
      {/* Financial KPI Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6B4C5A]">নগদ বিক্রি</p>
          <p className="text-2xl font-bold font-mono-num text-[#2A121E] mt-2">
            {formatINR(totals.cashSales)}
          </p>
          <p className="text-xs text-[#6B4C5A] mt-1 tabular-nums">
            বাকি আদায়: {formatINR(totals.dueCollections)}
          </p>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6B4C5A]">মোট দোকান খরচ</p>
          <p className="text-2xl font-bold font-mono-num text-[#8B0D47] mt-2">
            {formatINR(totals.expenses)}
          </p>
          <p className="text-xs text-[#6B4C5A] mt-1">
            ভাড়া, বিল ও বিবিধ ব্যয়
          </p>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6B4C5A]">হাতে নগদ ব্যালেন্স</p>
          <p className="text-2xl font-bold font-mono-num text-[#2A121E] mt-2">
            {formatINR(totals.netCashBalance)}
          </p>
          <p className="text-xs text-[#6B4C5A] mt-1 tabular-nums">
            (নগদ + আদায় − খরচ)
          </p>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6B4C5A]">প্রকৃত নিট লাভ</p>
          <p
            className={`text-2xl font-bold font-mono-num mt-2 ${
              totals.netRealizedProfit >= 0
                ? "text-emerald-700"
                : "text-[#9E1151]"
            }`}
          >
            {formatINR(totals.netRealizedProfit)}
          </p>
          <p className="text-xs text-[#6B4C5A] mt-1 tabular-nums">
            পণ্যের ক্রয়মূল্য {formatINR(totals.realizedCost)} বাদ দিয়ে
          </p>
        </div>
      </section>

      {/* Filter & Add Expense Bar */}
      <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#8D6E7B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="বিবরণ বা ক্রেতার নাম খুঁজুন..."
              className="w-full pl-10 pr-4 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#E7D5BC] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#FAF2E1] border border-[#EFE3CE] rounded-lg overflow-x-auto">
            {(
              [
                { id: "all", label: "সব এন্ট্রি" },
                { id: "cash_sale", label: "নগদ বিক্রি" },
                { id: "due_collection", label: "বাকি আদায়" },
                { id: "expense", label: "দোকান খরচ" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterType(f.id)}
                className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterType === f.id
                    ? "bg-[#FFFEFA] text-[#8B0D47] font-semibold shadow-xs"
                    : "text-[#6B4C5A] hover:text-[#2A121E]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowExpenseModal(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#A31253] hover:brightness-110 rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>দোকান খরচ যোগ করুন</span>
        </button>
      </div>

      {/* Ledger Entries List */}
      <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl overflow-hidden shadow-xs">
        {filteredEntries.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6B4C5A]">
            এই বিভাগে কোনো লেনদেন পাওয়া যায়নি।
          </div>
        ) : (
          <div className="divide-y divide-[#F4EBD9]">
            {filteredEntries.map((entry) => {
              const isExpense = entry.type === "expense";
              const typeLabel =
                entry.type === "cash_sale"
                  ? "নগদ বিক্রি"
                  : entry.type === "due_collection"
                  ? "বাকি আদায়"
                  : "দোকান খরচ";

              return (
                <div
                  key={entry.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FCF8EE]/80"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        isExpense
                          ? "bg-[#FBF0F4] text-[#8B0D47]"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {isExpense ? (
                        <ArrowUpRight className="w-4 h-4" />
                      ) : (
                        <ArrowDownLeft className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#2A121E] truncate">
                        {entry.title}
                        {entry.soldBy && (
                          <span className="text-xs font-normal text-[#8D6E7B] ml-1.5">
                            ({entry.soldBy})
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[#6B4C5A] mt-0.5">
                        <span
                          className={
                            isExpense
                              ? "text-[#8B0D47] font-medium"
                              : "text-emerald-700 font-medium"
                          }
                        >
                          {typeLabel}
                        </span>{" "}
                        · {entry.partyOrCategory} · {formatDateTimeBn(entry.date)}
                        {entry.note ? ` · ${entry.note}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-base font-bold font-mono-num ${
                        isExpense ? "text-[#9E1151]" : "text-emerald-700"
                      }`}
                    >
                      {isExpense ? "-" : "+"}
                      {formatINR(entry.amount)}
                    </span>

                    <button
                      type="button"
                      onClick={() => onDeleteLedgerEntry(entry.id)}
                      aria-label="এন্ট্রি মুছুন"
                      title="মুছুন"
                      className="w-9 h-9 flex items-center justify-center text-[#8D6E7B] hover:text-[#8B0D47] hover:bg-[#FBF0F4] rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Shop Expense Modal */}
      {showExpenseModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#2A121E]/55 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFEFA] w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-[#E7D5BC] p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#6E0A37]">
                নতুন দোকান খরচ যোগ করুন
              </h3>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                aria-label="বন্ধ করুন"
                className="w-10 h-10 flex items-center justify-center text-[#6B4C5A] hover:bg-[#FAF2E1] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                  খরচের বিবরণ *
                </label>
                <input
                  type="text"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="যেমন: কার্টন ও পলিব্যাগ ক্রয়"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                    খরচের ধরন
                  </label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                    টাকার পরিমাণ (₹) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="500"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono-num font-semibold bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                  নোট (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={expNote}
                  onChange={(e) => setExpNote(e.target.value)}
                  placeholder="অতিরিক্ত তথ্য"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                />
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowExpenseModal(false)}
                  className="flex-1 py-2.5 min-h-[44px] text-sm font-medium text-[#5A2D41] bg-[#FAF2E1] hover:bg-[#F3E5C8] rounded-lg cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#A31253] hover:brightness-110 rounded-lg cursor-pointer"
                >
                  খরচ সেভ করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
