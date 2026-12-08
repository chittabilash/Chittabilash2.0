export function formatINR(amount: number): string {
  const rounded = Math.round(amount);
  return `₹${rounded.toLocaleString("en-IN")}`;
}

export function formatINRDecimal(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function parseLocalDate(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const d = new Date(year, month, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d;
}

export function formatDateBn(isoString: string): string {
  try {
    const localDate = parseLocalDate(isoString);
    const date = localDate ?? new Date(isoString);
    return new Intl.DateTimeFormat("bn-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(date);
  } catch {
    return isoString;
  }
}

export function formatDateTimeBn(isoString: string): string {
  try {
    const date = new Date(isoString);
    return new Intl.DateTimeFormat("bn-IN", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return isoString;
  }
}

export type ExpiryStatusKind = "none" | "expired" | "critical" | "soon" | "safe";

export interface ExpiryEvaluation {
  status: ExpiryStatusKind;
  isWithinSixMonthsOrExpired: boolean;
  daysRemaining: number | null;
  durationLabel: string;
}

function addMonthsClamped(base: Date, months: number): Date {
  const targetMonth = base.getMonth() + months;
  const candidate = new Date(base.getFullYear(), targetMonth, base.getDate());
  const expectedMonth = ((targetMonth % 12) + 12) % 12;
  if (candidate.getMonth() !== expectedMonth) {
    return new Date(base.getFullYear(), targetMonth + 1, 0);
  }
  return candidate;
}

export function formatRemainingDurationBn(daysRemaining: number): string {
  if (daysRemaining < 0) {
    const pastDays = Math.abs(daysRemaining);
    if (pastDays >= 30) {
      const months = Math.floor(pastDays / 30);
      const remDays = pastDays % 30;
      return remDays > 0
        ? `${months} মাস ${remDays} দিন আগে মেয়াদ শেষ`
        : `${months} মাস আগে মেয়াদ শেষ`;
    }
    return `${pastDays} দিন আগে মেয়াদ শেষ`;
  }
  if (daysRemaining === 0) {
    return "আজই মেয়াদ শেষ";
  }
  if (daysRemaining < 30) {
    return `আর ${daysRemaining} দিন বাকি`;
  }
  const months = Math.floor(daysRemaining / 30);
  const remDays = daysRemaining % 30;
  return remDays > 0
    ? `আর ${months} মাস ${remDays} দিন বাকি`
    : `আর ${months} মাস বাকি`;
}

export function evaluateProductExpiry(
  expiryDate?: string,
  referenceDate: Date = new Date()
): ExpiryEvaluation {
  if (!expiryDate || !expiryDate.trim()) {
    return {
      status: "none",
      isWithinSixMonthsOrExpired: false,
      daysRemaining: null,
      durationLabel: "",
    };
  }
  const exp = parseLocalDate(expiryDate);
  if (!exp) {
    return {
      status: "none",
      isWithinSixMonthsOrExpired: false,
      daysRemaining: null,
      durationLabel: "",
    };
  }

  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const sixMonthsCutoff = addMonthsClamped(today, 6);
  const daysRemaining = Math.round(
    (exp.getTime() - today.getTime()) / 86400000
  );
  const durationLabel = formatRemainingDurationBn(daysRemaining);

  if (daysRemaining < 0) {
    return {
      status: "expired",
      isWithinSixMonthsOrExpired: true,
      daysRemaining,
      durationLabel,
    };
  }
  if (daysRemaining <= 30) {
    return {
      status: "critical",
      isWithinSixMonthsOrExpired: true,
      daysRemaining,
      durationLabel,
    };
  }
  if (exp.getTime() <= sixMonthsCutoff.getTime()) {
    return {
      status: "soon",
      isWithinSixMonthsOrExpired: true,
      daysRemaining,
      durationLabel,
    };
  }
  return {
    status: "safe",
    isWithinSixMonthsOrExpired: false,
    daysRemaining,
    durationLabel,
  };
}

export function calcMarginPercent(buyingPrice: number, sellingPrice: number): number {
  if (buyingPrice <= 0) return 0;
  return Math.round(((sellingPrice - buyingPrice) / buyingPrice) * 100);
}

export function calcGrossMarginPercent(buyingPrice: number, sellingPrice: number): number {
  if (sellingPrice <= 0) return 0;
  return Math.round(((sellingPrice - buyingPrice) / sellingPrice) * 1000) / 10;
}

export function calcUnitProfit(buyingPrice: number, sellingPrice: number): number {
  return Math.round(sellingPrice - buyingPrice);
}
