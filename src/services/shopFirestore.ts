import { User } from "firebase/auth";
import { ApiFetchError, fetchJsonSafe } from "../utils/safeFetchJson";
import {
  AllowedEmailRecord,
  CustomerDue,
  LedgerEntry,
  Product,
  ShopDataState,
  StaffProfile,
  StaffRole,
} from "../types";

export const SHOP_ID = "roop-o-lekhoni";
export const BOOTSTRAP_OWNER_EMAIL = "champakdal@gmail.com";
export const BOOTSTRAP_OWNER_EMAILS = [
  "champakdal@gmail.com",
  "chittabilash@gmail.com",
] as const;

export interface WorkspaceEnsureResult {
  authorized: boolean;
  isFirebaseAdmin: boolean;
  email: string;
  needsOwnerInit?: boolean;
  adminStatus?: {
    hasEnvAdmin: boolean;
    adminId: string;
    hasStoredAdminCred: boolean;
  };
}

type RefreshListener = () => void;
const refreshListeners = new Set<RefreshListener>();

function notifyRefresh() {
  refreshListeners.forEach((fn) => fn());
}

export async function ensureShopWorkspace(
  user: User
): Promise<WorkspaceEnsureResult> {
  const email = (user.email || "").trim().toLowerCase();
  if (!email) {
    return { authorized: false, isFirebaseAdmin: false, email: "" };
  }

  try {
    const data = await fetchJsonSafe<{
      authorized: boolean;
      isFirebaseAdmin: boolean;
      email: string;
      adminStatus?: {
        hasEnvAdmin: boolean;
        adminId: string;
        hasStoredAdminCred: boolean;
      };
    }>("/api/shop/workspace");

    return {
      authorized: Boolean(data.authorized),
      isFirebaseAdmin: Boolean(data.isFirebaseAdmin),
      email: data.email || email,
      adminStatus: data.adminStatus,
    };
  } catch (err) {
    if (err instanceof ApiFetchError && err.status === 403) {
      return {
        authorized: false,
        isFirebaseAdmin: false,
        email,
      };
    }
    throw err;
  }
}

export async function setupFirstRunAdminInCloud(
  password: string
): Promise<StaffProfile> {
  const res = await fetchJsonSafe<{ profile: StaffProfile }>(
    "/api/auth/setup-first-admin",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    },
    "অ্যাডমিন সেটআপ সম্পন্ন করা যায়নি।"
  );
  notifyRefresh();
  return res.profile;
}

export async function verifyOperatorLogin(
  usernameInput: string,
  password: string
): Promise<
  | { ok: true; profile: StaffProfile }
  | { ok: false; error: string }
> {
  const username = usernameInput.trim();
  if (!/^[a-zA-Z0-9_.-]{2,40}$/.test(username)) {
    return {
      ok: false,
      error: "সঠিক ইউজার আইডি দিন (শুধুমাত্র ইংরেজি অক্ষর, সংখ্যা, _ বা -)।",
    };
  }

  try {
    const data = await fetchJsonSafe<{
      ok: boolean;
      profile?: StaffProfile;
      error?: string;
    }>(
      "/api/auth/verify-operator",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      },
      "ইউজার আইডি বা পাসওয়ার্ড ভুল হয়েছে।"
    );
    if (!data.ok || !data.profile) {
      return {
        ok: false,
        error: data.error || "ইউজার আইডি বা পাসওয়ার্ড ভুল হয়েছে।",
      };
    }
    return { ok: true, profile: data.profile };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "ইউজার আইডি বা পাসওয়ার্ড ভুল হয়েছে।",
    };
  }
}

export async function createStaffUserInCloud(params: {
  username: string;
  displayName: string;
  password: string;
  role: StaffRole;
  adminUsername: string;
}): Promise<void> {
  await fetchJsonSafe(
    "/api/shop/staff",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    },
    "নতুন ইউজার তৈরি করা যায়নি।"
  );
  notifyRefresh();
}

export async function resetStaffPasswordInCloud(params: {
  username: string;
  newPassword: string;
  adminUsername: string;
}): Promise<void> {
  await fetchJsonSafe(
    `/api/shop/staff/${encodeURIComponent(params.username.trim())}/reset-password`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newPassword: params.newPassword }),
    },
    "পাসওয়ার্ড পরিবর্তন করা যায়নি।"
  );
  notifyRefresh();
}

export async function toggleStaffActiveInCloud(
  profile: StaffProfile,
  nextActive: boolean
): Promise<void> {
  await fetchJsonSafe(
    `/api/shop/staff/${encodeURIComponent(profile.username)}/active`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: nextActive }),
    },
    "স্ট্যাটাস পরিবর্তন করা যায়নি।"
  );
  notifyRefresh();
}

export async function deleteStaffUserInCloud(username: string): Promise<void> {
  await fetchJsonSafe(
    `/api/shop/staff/${encodeURIComponent(username.trim())}`,
    {
      method: "DELETE",
    },
    "ইউজার মুছে ফেলা যায়নি।"
  );
  notifyRefresh();
}

export async function addAllowedEmailInCloud(
  emailInput: string,
  addedBy: string
): Promise<void> {
  await fetchJsonSafe(
    "/api/shop/allowed-emails",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailInput, addedBy }),
    },
    "ইমেইল যোগ করা যায়নি।"
  );
  notifyRefresh();
}

export async function removeAllowedEmailInCloud(email: string): Promise<void> {
  await fetchJsonSafe(
    `/api/shop/allowed-emails/${encodeURIComponent(email.trim().toLowerCase())}`,
    {
      method: "DELETE",
    },
    "ইমেইল সরানো যায়নি।"
  );
  notifyRefresh();
}

export function subscribeShopData(callbacks: {
  isFirebaseAdmin: boolean;
  onCategories: (categories: string[]) => void;
  onProducts: (products: Product[]) => void;
  onDues: (dues: CustomerDue[]) => void;
  onLedger: (entries: LedgerEntry[]) => void;
  onStaffProfiles: (profiles: StaffProfile[]) => void;
  onAllowedEmails: (emails: AllowedEmailRecord[]) => void;
  onError?: (err: unknown) => void;
}): () => void {
  let active = true;
  let inFlight = false;

  const loadSnapshot = async () => {
    if (!active || inFlight) return;
    inFlight = true;
    try {
      const data = await fetchJsonSafe<{
        shopData: ShopDataState;
        staffProfiles: StaffProfile[];
        allowedEmails: AllowedEmailRecord[];
      }>("/api/shop/data");
      if (!active) return;
      callbacks.onCategories(data.shopData.categories);
      callbacks.onProducts(data.shopData.products);
      callbacks.onDues(data.shopData.customerDues);
      callbacks.onLedger(data.shopData.ledgerEntries);
      if (callbacks.isFirebaseAdmin) {
        callbacks.onStaffProfiles(data.staffProfiles || []);
        callbacks.onAllowedEmails(data.allowedEmails || []);
      }
    } catch (err) {
      if (active) {
        callbacks.onError?.(err);
      }
    } finally {
      inFlight = false;
    }
  };

  void loadSnapshot();

  const onRefreshEvent = () => {
    void loadSnapshot();
  };
  refreshListeners.add(onRefreshEvent);

  const onWindowFocus = () => {
    void loadSnapshot();
  };
  window.addEventListener("focus", onWindowFocus);

  return () => {
    active = false;
    refreshListeners.delete(onRefreshEvent);
    window.removeEventListener("focus", onWindowFocus);
  };
}

export async function addCategoryInCloud(
  categoryName: string,
  operatorUsername: string
): Promise<void> {
  await fetchJsonSafe(
    "/api/shop/categories",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: categoryName, operatorUsername }),
    },
    "ক্যাটাগরি যোগ করতে সমস্যা হয়েছে।"
  );
  notifyRefresh();
}

export async function saveProductInCloud(
  productData: Omit<Product, "id" | "updatedAt">,
  operatorUsername: string,
  existingId?: string
): Promise<void> {
  await fetchJsonSafe(
    "/api/shop/products",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productData, existingId, operatorUsername }),
    },
    "পণ্য সংরক্ষণ করতে সমস্যা হয়েছে।"
  );
  notifyRefresh();
}

export async function adjustStockInCloud(
  product: Product,
  delta: number,
  operatorUsername: string
): Promise<void> {
  await fetchJsonSafe(
    `/api/shop/products/${encodeURIComponent(product.id)}/stock`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delta, operatorUsername }),
    },
    "স্টক আপডেট করতে সমস্যা হয়েছে।"
  );
  notifyRefresh();
}

export async function deleteProductInCloud(productId: string): Promise<void> {
  await fetchJsonSafe(
    `/api/shop/products/${encodeURIComponent(productId)}`,
    {
      method: "DELETE",
    },
    "পণ্য মুছতে সমস্যা হয়েছে।"
  );
  notifyRefresh();
}

export async function recordSaleInCloud(params: {
  product: Product;
  customerDues: CustomerDue[];
  quantity: number;
  unitPrice: number;
  paymentMode: "cash" | "credit";
  customerName: string;
  phone: string;
  paidNow: number;
  operatorUsername: string;
}): Promise<{ dueAmount: number; totalBill: number }> {
  const result = await fetchJsonSafe<{ dueAmount: number; totalBill: number }>(
    "/api/shop/sales",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: params.product.id,
        quantity: params.quantity,
        unitPrice: params.unitPrice,
        paymentMode: params.paymentMode,
        customerName: params.customerName,
        phone: params.phone,
        paidNow: params.paidNow,
        operatorUsername: params.operatorUsername,
      }),
    },
    "বিক্রি নথিভুক্ত করতে সমস্যা হয়েছে।"
  );
  notifyRefresh();
  return result;
}

export async function receiveDuePaymentInCloud(params: {
  customer: CustomerDue;
  amount: number;
  note: string;
  operatorUsername: string;
}): Promise<void> {
  await fetchJsonSafe(
    `/api/shop/dues/${encodeURIComponent(params.customer.id)}/payment`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: params.amount,
        note: params.note,
        operatorUsername: params.operatorUsername,
      }),
    },
    "বাকি জমা সংরক্ষণ করতে সমস্যা হয়েছে।"
  );
  notifyRefresh();
}

export async function addExpenseInCloud(params: {
  title: string;
  category: string;
  amount: number;
  note: string;
  operatorUsername: string;
}): Promise<void> {
  await fetchJsonSafe(
    "/api/shop/expenses",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    },
    "খরচ যোগ করতে সমস্যা হয়েছে।"
  );
  notifyRefresh();
}

export async function deleteLedgerEntryInCloud(entryId: string): Promise<void> {
  await fetchJsonSafe(
    `/api/shop/ledger/${encodeURIComponent(entryId)}`,
    {
      method: "DELETE",
    },
    "হিসাব এন্ট্রি মুছতে সমস্যা হয়েছে।"
  );
  notifyRefresh();
}

export async function updateAiVelocitiesInCloud(
  _products: Product[],
  predictions: Array<{
    id: string;
    estimatedMonthlySales: number;
    demandNote: string;
  }>,
  operatorUsername: string
): Promise<void> {
  await fetchJsonSafe(
    "/api/shop/ai-velocities",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ predictions, operatorUsername }),
    },
    "এআই বিশ্লেষণ সংরক্ষণ করা যায়নি।"
  );
  notifyRefresh();
}

export async function importShopDataToCloud(
  data: ShopDataState,
  operatorUsername: string
): Promise<void> {
  await fetchJsonSafe(
    "/api/shop/import",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data, operatorUsername }),
    },
    "ব্যাকআপ ইমপোর্ট করতে সমস্যা হয়েছে।"
  );
  notifyRefresh();
}

export async function insertRandomMockDataInCloud(
  operatorUsername: string
): Promise<{
  productsCount: number;
  duesCount: number;
  ledgerCount: number;
}> {
  const res = await fetchJsonSafe<{
    productsCount: number;
    duesCount: number;
    ledgerCount: number;
  }>(
    "/api/shop/admin/mock",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operatorUsername }),
    },
    "মক টেস্ট ডাটা যোগ করতে সমস্যা হয়েছে।"
  );
  notifyRefresh();
  return res;
}

export async function resetAllShopDataInCloud(): Promise<void> {
  await fetchJsonSafe(
    "/api/shop/admin/reset",
    {
      method: "POST",
    },
    "ডাটা রিসেট করতে সমস্যা হয়েছে।"
  );
  notifyRefresh();
}
