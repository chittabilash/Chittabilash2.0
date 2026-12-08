import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  IndianRupee,
  Phone,
  Search,
  UserCheck,
  X,
} from "lucide-react";
import { CustomerDue } from "../types";
import { formatDateTimeBn, formatINR } from "../utils/formatters";

interface DuesTabProps {
  customerDues: CustomerDue[];
  onReceivePayment: (customerId: string, amount: number, note: string) => void;
}

export default function DuesTab({
  customerDues,
  onReceivePayment,
}: DuesTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [showSettled, setShowSettled] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<CustomerDue | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<string>("");
  const [paymentNote, setPaymentNote] = useState<string>("বাকি টাকা জমা");

  const summary = useMemo(() => {
    const pendingList = customerDues.filter((c) => c.totalDue > 0);
    const totalPendingAmount = pendingList.reduce(
      (sum, c) => sum + c.totalDue,
      0
    );
    return {
      totalPendingAmount,
      pendingCount: pendingList.length,
      settledCount: customerDues.length - pendingList.length,
    };
  }, [customerDues]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customerDues
      .filter((c) => (showSettled ? true : c.totalDue > 0))
      .filter((c) => {
        if (!q) return true;
        return (
          c.customerName.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.totalDue - a.totalDue);
  }, [customerDues, showSettled, searchQuery]);

  const openPaymentModal = (customer: CustomerDue) => {
    setPaymentTarget(customer);
    setPaymentAmount(String(customer.totalDue));
    setPaymentNote("বাকি টাকা জমা");
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTarget) return;
    const amt = Math.round(Number(paymentAmount) || 0);
    if (amt <= 0 || amt > paymentTarget.totalDue) return;
    onReceivePayment(
      paymentTarget.id,
      amt,
      paymentNote.trim() || "বাকি টাকা জমা"
    );
    setPaymentTarget(null);
  };

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6B4C5A]">মোট কাস্টমার বাকি পাওনা</p>
          <p className="text-2xl font-bold font-mono-num text-[#8B0D47] mt-2">
            {formatINR(summary.totalPendingAmount)}
          </p>
        </div>
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6B4C5A]">বাকি থাকা কাস্টমার</p>
          <p className="text-2xl font-bold font-mono-num text-[#2A121E] mt-2">
            {summary.pendingCount} জন
          </p>
        </div>
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6B4C5A]">পরিশোধ সম্পন্ন খাতা</p>
          <p className="text-2xl font-bold font-mono-num text-emerald-700 mt-2">
            {summary.settledCount} জন
          </p>
        </div>
      </section>

      {/* Search & Filter Bar */}
      <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8D6E7B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="কাস্টমারের নাম বা ফোন নম্বর দিয়ে খুঁজুন..."
            className="w-full pl-10 pr-4 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#E7D5BC] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#FAF2E1] border border-[#EFE3CE] rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setShowSettled(false)}
            className={`px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !showSettled
                ? "bg-[#FFFEFA] text-[#8B0D47] font-semibold shadow-xs"
                : "text-[#6B4C5A] hover:text-[#2A121E]"
            }`}
          >
            বাকি আছে ({summary.pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setShowSettled(true)}
            className={`px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showSettled
                ? "bg-[#FFFEFA] text-[#2A121E] font-semibold shadow-xs"
                : "text-[#6B4C5A] hover:text-[#2A121E]"
            }`}
          >
            সকল কাস্টমার ({customerDues.length})
          </button>
        </div>
      </div>

      {/* Customer List */}
      {filteredCustomers.length === 0 ? (
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-10 text-center">
          <UserCheck className="w-7 h-7 text-emerald-700 mx-auto mb-2" />
          <p className="text-base font-medium text-[#2A121E]">
            কোনো বাকি পাওনা নেই
          </p>
          <p className="text-sm text-[#6B4C5A] mt-1">
            &ldquo;বিক্রি যুক্ত করুন&rdquo; থেকে বাকি / আংশিক বাকি বিক্রি করলে কাস্টমারের নাম এখানে যুক্ত হবে।
          </p>
        </div>
      ) : (
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl divide-y divide-[#EFE3CE] shadow-xs">
          {filteredCustomers.map((customer) => {
            const isExpanded = expandedId === customer.id;
            const isSettled = customer.totalDue <= 0;

            return (
              <div key={customer.id} className="p-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-base font-semibold text-[#2A121E]">
                        {customer.customerName}
                      </h3>
                      {isSettled && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>পরিশোধিত</span>
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B4C5A]">
                      {customer.phone && (
                        <a
                          href={`tel:${customer.phone}`}
                          className="inline-flex items-center gap-1 text-[#5A2D41] hover:text-[#8B0D47] font-mono-num"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{customer.phone}</span>
                        </a>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>
                        সর্বশেষ লেনদেন: {formatDateTimeBn(customer.lastTransactionDate)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : customer.id)
                        }
                        className="inline-flex items-center gap-0.5 text-[#8B0D47] font-medium hover:underline cursor-pointer"
                      >
                        <span>ইতিহাস ({customer.history.length})</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <div className="sm:text-right">
                      <p className="text-xs text-[#6B4C5A]">মোট বাকি</p>
                      <p
                        className={`text-xl font-bold font-mono-num ${
                          isSettled ? "text-emerald-700" : "text-[#8B0D47]"
                        }`}
                      >
                        {formatINR(customer.totalDue)}
                      </p>
                    </div>

                    {!isSettled && (
                      <button
                        type="button"
                        onClick={() => openPaymentModal(customer)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <IndianRupee className="w-3.5 h-3.5" />
                        <span>টাকা জমা নিন</span>
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-4 pt-3 border-t border-[#EFE3CE] space-y-2">
                    <p className="text-xs font-semibold text-[#5A2D41]">
                      লেনদেনের বিবরণ
                    </p>
                    <div className="divide-y divide-[#F4EBD9]">
                      {customer.history.map((h) => (
                        <div
                          key={h.id}
                          className="py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <p className="text-[#2A121E] font-medium">{h.note}</p>
                            <p className="text-[#8D6E7B] mt-0.5">
                              {formatDateTimeBn(h.date)}
                            </p>
                          </div>
                          <span
                            className={`font-mono-num font-semibold shrink-0 ${
                              h.type === "payment"
                                ? "text-emerald-700"
                                : "text-[#8B0D47]"
                            }`}
                          >
                            {h.type === "payment" ? "জমা -" : "বাকি +"}
                            {formatINR(h.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Receive Payment Modal */}
      {paymentTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#2A121E]/55 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFEFA] w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-[#E7D5BC] p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#6E0A37]">
                  বাকি টাকা জমা নিন
                </h3>
                <p className="text-xs text-[#6B4C5A] mt-0.5">
                  {paymentTarget.customerName} · বর্তমান বাকি{" "}
                  <strong className="font-mono-num text-[#8B0D47]">
                    {formatINR(paymentTarget.totalDue)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentTarget(null)}
                aria-label="বন্ধ করুন"
                className="w-10 h-10 flex items-center justify-center text-[#6B4C5A] hover:bg-[#FAF2E1] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmPayment} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#5A2D41]">
                    জমার পরিমাণ (₹)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setPaymentAmount(String(paymentTarget.totalDue))
                    }
                    className="text-xs font-medium text-[#8B0D47] hover:underline cursor-pointer"
                  >
                    পুরো {formatINR(paymentTarget.totalDue)} জমা দিন
                  </button>
                </div>
                <input
                  type="number"
                  min={1}
                  max={paymentTarget.totalDue}
                  required
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-base font-mono-num font-bold bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                />
                {Number(paymentAmount) > 0 &&
                  Number(paymentAmount) <= paymentTarget.totalDue && (
                    <p className="text-xs text-[#6B4C5A] mt-1.5 tabular-nums">
                      জমার পর অবশিষ্ট বাকি থাকবে:{" "}
                      <strong className="font-mono-num text-[#2A121E]">
                        {formatINR(
                          paymentTarget.totalDue - Number(paymentAmount)
                        )}
                      </strong>
                    </p>
                  )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                  মন্তব্য (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                  placeholder="যেমন: নগদ / ইউপিআই জমা"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                />
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setPaymentTarget(null)}
                  className="flex-1 py-2.5 min-h-[44px] text-sm font-medium text-[#5A2D41] bg-[#FAF2E1] hover:bg-[#F3E5C8] rounded-lg cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                >
                  জমা নিশ্চিত করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
