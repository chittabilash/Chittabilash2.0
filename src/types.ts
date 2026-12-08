export type TabId =
  | "dashboard"
  | "stock"
  | "expiry"
  | "analyzer"
  | "dues"
  | "ledger"
  | "reports";

export const DEFAULT_CATEGORIES = [
  "Bangles & Kada",
  "Creams & Facewash",
  "Earrings & Jhumka",
  "Eyeliners & Kajal",
  "Lipsticks",
  "Notebooks & Diaries",
  "Office & Art Stationery",
  "Pens & Pencils",
  "Perfumes & Deodorants",
] as const;

export type StaffRole = "admin" | "staff";

export interface StaffProfile {
  username: string;
  displayName: string;
  role: StaffRole;
  isActive: boolean;
  createdBy: string;
}

export interface OperatorSession {
  username: string;
  displayName: string;
  role: StaffRole;
}

export interface AllowedEmailRecord {
  email: string;
  role: "staff";
  addedBy: string;
}

export interface Product {
  id: string;
  category: string;
  brand: string;
  name: string;
  buyingPrice: number;
  sellingPrice: number;
  stock: number;
  reorderThreshold: number;
  monthlySalesVelocity: number;
  expiryDate?: string;
  soldThisMonth?: number;
  aiDemandNote?: string;
  lastSoldBy?: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface DueHistoryItem {
  id: string;
  date: string;
  type: "credit_sale" | "payment";
  amount: number;
  note: string;
}

export interface CustomerDue {
  id: string;
  customerName: string;
  phone: string;
  totalDue: number;
  lastTransactionDate: string;
  history: DueHistoryItem[];
  updatedBy?: string;
}

export type LedgerEntryType = "cash_sale" | "due_collection" | "expense";

export interface LedgerEntry {
  id: string;
  date: string;
  type: LedgerEntryType;
  title: string;
  partyOrCategory: string;
  amount: number;
  realizedCost: number;
  note?: string;
  soldBy?: string;
  productId?: string;
  productName?: string;
  quantity?: number;
}

export interface ShopDataState {
  categories: string[];
  products: Product[];
  customerDues: CustomerDue[];
  ledgerEntries: LedgerEntry[];
}

export type SortOption =
  | "default"
  | "top_price"
  | "top_margin"
  | "low_stock"
  | "most_invested"
  | "expiry_soon";
