import { User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  db,
  handleFirestoreError,
  isTransientFirestoreNetworkError,
  OperationType,
} from "../firebase";
import { generateRandomMockShopData } from "../data/mockTestData";
import { INITIAL_SHOP_DATA } from "../data/seedData";
import { fetchJsonSafe } from "../utils/safeFetchJson";
import {
  AllowedEmailRecord,
  CustomerDue,
  DEFAULT_CATEGORIES,
  DueHistoryItem,
  LedgerEntry,
  Product,
  ShopDataState,
  StaffProfile,
  StaffRole,
} from "../types";
import { formatINR } from "../utils/formatters";

export const SHOP_ID = "roop-o-lekhoni";
export const BOOTSTRAP_OWNER_EMAIL = "champakdal@gmail.com";
export const BOOTSTRAP_OWNER_EMAILS = [
  "champakdal@gmail.com",
  "chittabilash@gmail.com",
] as const;

async function withTransientRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isTransientFirestoreNetworkError(err) || attempt === 2) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export function sanitizeDocId(raw: string, prefix = "id"): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 96);
  if (cleaned.length >= 1) return cleaned;
  return `${prefix}_${Date.now()}`;
}

export function generateUniqueDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === "string" && val.trim().length > 0) {
    return val;
  }
  return new Date().toISOString();
}

function clampString(val: string | undefined, maxLen: number): string {
  return (val || "").trim().slice(0, maxLen);
}

export interface WorkspaceEnsureResult {
  authorized: boolean;
  isFirebaseAdmin: boolean;
  email: string;
  needsOwnerInit?: boolean;
}

export async function ensureShopWorkspace(
  user: User
): Promise<WorkspaceEnsureResult> {
  const email = (user.email || "").trim().toLowerCase();
  const isOwner = (BOOTSTRAP_OWNER_EMAILS as readonly string[]).includes(email);
  const shopRef = doc(db, "shops", SHOP_ID);
  const memberRef = doc(db, "shops", SHOP_ID, "members", user.uid);

  if (isOwner) {
    try {
      await withTransientRetry(async () => {
        const shopSnap = await getDoc(shopRef);
        if (!shopSnap.exists()) {
          await setDoc(shopRef, {
            name: "চিত্তবিলাস",
            ownerUid: user.uid,
            ownerEmail: email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (shopSnap.data()?.name !== "চিত্তবিলাস") {
          await updateDoc(shopRef, {
            name: "চিত্তবিলাস",
            updatedAt: serverTimestamp(),
          });
        }
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shops/${SHOP_ID}`);
    }

    try {
      await withTransientRetry(async () => {
        const memberSnap = await getDoc(memberRef);
        if (!memberSnap.exists()) {
          await setDoc(memberRef, {
            uid: user.uid,
            email,
            role: "admin",
            joinedAt: serverTimestamp(),
          });
        }
      });
      return {
        authorized: true,
        isFirebaseAdmin: true,
        email,
        needsOwnerInit: false,
      };
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `shops/${SHOP_ID}/members/${user.uid}`
      );
    }
  }

  // Non-owner Google account: verify membership or allowlist
  try {
    const memberResult = await withTransientRetry(async () => {
      const memberSnap = await getDoc(memberRef);
      if (!memberSnap.exists()) return null;
      const memberRole = memberSnap.data()?.role === "admin" ? "admin" : "staff";
      const shopSnap = await getDoc(shopRef);
      return { memberRole, shopExists: shopSnap.exists() };
    });
    if (memberResult) {
      if (!memberResult.shopExists) {
        return {
          authorized: false,
          isFirebaseAdmin: false,
          email,
          needsOwnerInit: true,
        };
      }
      return {
        authorized: true,
        isFirebaseAdmin: memberResult.memberRole === "admin",
        email,
      };
    }
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.GET,
      `shops/${SHOP_ID}/members/${user.uid}`
    );
  }

  try {
    return await withTransientRetry(async () => {
      const allowRef = doc(db, "shops", SHOP_ID, "allowedEmails", email);
      const allowSnap = await getDoc(allowRef);
      if (!allowSnap.exists()) {
        return { authorized: false, isFirebaseAdmin: false, email };
      }

      await setDoc(memberRef, {
        uid: user.uid,
        email,
        role: "staff",
        joinedAt: serverTimestamp(),
      });

      const shopSnap = await getDoc(shopRef);
      if (!shopSnap.exists()) {
        return {
          authorized: false,
          isFirebaseAdmin: false,
          email,
          needsOwnerInit: true,
        };
      }

      return { authorized: true, isFirebaseAdmin: false, email };
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `shops/${SHOP_ID}/allowedEmails/${email}`
    );
  }
}

export async function getAdminSetupStatus(adminId: string): Promise<{
  hasEnvAdmin: boolean;
  adminId: string;
  hasStoredAdminCred: boolean;
}> {
  const envData = await fetchJsonSafe<{
    hasEnvAdmin?: boolean;
    adminId?: string;
  }>("/api/auth/admin-env-status");
  const resolvedAdminId = (envData.adminId || adminId || "champak").trim();
  const credRef = doc(
    db,
    "shops",
    SHOP_ID,
    "staffCredentials",
    sanitizeDocId(resolvedAdminId, "champak")
  );
  let hasStoredAdminCred = false;
  try {
    const snap = await withTransientRetry(() => getDoc(credRef));
    hasStoredAdminCred = snap.exists();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.GET,
      `shops/${SHOP_ID}/staffCredentials/${resolvedAdminId}`
    );
  }

  return {
    hasEnvAdmin: Boolean(envData.hasEnvAdmin),
    adminId: resolvedAdminId,
    hasStoredAdminCred,
  };
}

export async function verifyOperatorLogin(
  usernameInput: string,
  password: string
): Promise<
  | { ok: true; profile: StaffProfile }
  | { ok: false; error: string }
> {
  const username = usernameInput.trim();
  if (!/^[a-zA-Z0-9_-]{2,40}$/.test(username)) {
    return {
      ok: false,
      error: "সঠিক ইউজার আইডি দিন (শুধুমাত্র ইংরেজি অক্ষর, সংখ্যা, _ বা -)।",
    };
  }

  const profileRef = doc(db, "shops", SHOP_ID, "staffProfiles", username);
  const credRef = doc(db, "shops", SHOP_ID, "staffCredentials", username);

  let profileSnap;
  let credSnap;
  try {
    [profileSnap, credSnap] = await Promise.all([
      getDoc(profileRef),
      getDoc(credRef),
    ]);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.GET,
      `shops/${SHOP_ID}/staffProfiles/${username}`
    );
  }

  const credData = credSnap.exists() ? credSnap.data() : null;
  let verifyData: { valid?: boolean; source?: string; error?: string };
  try {
    verifyData = await fetchJsonSafe<{
      valid?: boolean;
      source?: string;
      error?: string;
    }>(
      "/api/auth/verify-password",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          passwordHash: credData?.passwordHash || "",
          salt: credData?.salt || "",
        }),
      },
      "ইউজার আইডি বা পাসওয়ার্ড ভুল হয়েছে।"
    );
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "ইউজার আইডি বা পাসওয়ার্ড ভুল হয়েছে।",
    };
  }

  if (!verifyData.valid) {
    return {
      ok: false,
      error: verifyData.error || "ইউজার আইডি বা পাসওয়ার্ড ভুল হয়েছে।",
    };
  }

  if (profileSnap.exists()) {
    const d = profileSnap.data();
    if (d.isActive === false) {
      return {
        ok: false,
        error: "এই ইউজার অ্যাকাউন্টটি অ্যাডমিন দ্বারা নিষ্ক্রিয় করা হয়েছে।",
      };
    }
    return {
      ok: true,
      profile: {
        username: String(d.username || username),
        displayName: String(d.displayName || username),
        role: d.role === "admin" ? "admin" : "staff",
        isActive: d.isActive !== false,
        createdBy: String(d.createdBy || "system"),
      },
    };
  }

  // Env-configured admin before first Firestore profile write
  if (verifyData.source === "env") {
    return {
      ok: true,
      profile: {
        username,
        displayName: username,
        role: "admin",
        isActive: true,
        createdBy: "env",
      },
    };
  }

  return {
    ok: false,
    error: "ইউজার প্রোফাইল পাওয়া যায়নি। অনুগ্রহ করে অ্যাডমিনের সাথে যোগাযোগ করুন।",
  };
}

export async function createStaffUserInCloud(params: {
  username: string;
  displayName: string;
  password: string;
  role: StaffRole;
  adminUsername: string;
}): Promise<void> {
  const username = params.username.trim();
  const displayName = clampString(params.displayName, 80) || username;
  const adminUsername = clampString(params.adminUsername, 40) || "champak";

  if (!/^[a-zA-Z0-9_-]{2,40}$/.test(username)) {
    throw new Error(
      "ইউজার আইডি ২-৪০ অক্ষরের মধ্যে হতে হবে (শুধুমাত্র a-z, 0-9, _ বা - ব্যবহার করুন)।"
    );
  }
  if (params.password.length < 4 || params.password.length > 128) {
    throw new Error("পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।");
  }

  const hashData = await fetchJsonSafe<{
    passwordHash?: string;
    salt?: string;
    error?: string;
  }>(
    "/api/auth/hash-password",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: params.password }),
    },
    "পাসওয়ার্ড হ্যাশ করা যায়নি।"
  );
  if (!hashData.passwordHash || !hashData.salt) {
    throw new Error(hashData.error || "পাসওয়ার্ড হ্যাশ করা যায়নি।");
  }

  const profileRef = doc(db, "shops", SHOP_ID, "staffProfiles", username);
  const credRef = doc(db, "shops", SHOP_ID, "staffCredentials", username);

  try {
    const existing = await getDoc(profileRef);
    if (existing.exists()) {
      throw new Error(`"${username}" আইডি আগে থেকেই তৈরি করা আছে।`);
    }

    const batch = writeBatch(db);
    batch.set(profileRef, {
      username,
      displayName,
      role: params.role,
      isActive: true,
      createdBy: adminUsername,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(credRef, {
      username,
      passwordHash: hashData.passwordHash,
      salt: hashData.salt,
      updatedBy: adminUsername,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    if (err instanceof Error && err.message.includes("আগে থেকেই")) {
      throw err;
    }
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `shops/${SHOP_ID}/staffProfiles/${username}`
    );
  }
}

export async function resetStaffPasswordInCloud(params: {
  username: string;
  newPassword: string;
  adminUsername: string;
}): Promise<void> {
  const username = params.username.trim();
  const adminUsername = clampString(params.adminUsername, 40) || "champak";
  if (params.newPassword.length < 4 || params.newPassword.length > 128) {
    throw new Error("নতুন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।");
  }

  const hashData = await fetchJsonSafe<{
    passwordHash?: string;
    salt?: string;
    error?: string;
  }>(
    "/api/auth/hash-password",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: params.newPassword }),
    },
    "পাসওয়ার্ড হ্যাশ করা যায়নি।"
  );
  if (!hashData.passwordHash || !hashData.salt) {
    throw new Error(hashData.error || "পাসওয়ার্ড হ্যাশ করা যায়নি।");
  }

  const credRef = doc(db, "shops", SHOP_ID, "staffCredentials", username);
  try {
    const snap = await getDoc(credRef);
    if (snap.exists()) {
      await updateDoc(credRef, {
        passwordHash: hashData.passwordHash,
        salt: hashData.salt,
        updatedBy: adminUsername,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(credRef, {
        username,
        passwordHash: hashData.passwordHash,
        salt: hashData.salt,
        updatedBy: adminUsername,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `shops/${SHOP_ID}/staffCredentials/${username}`
    );
  }
}

export async function toggleStaffActiveInCloud(
  profile: StaffProfile,
  isActive: boolean
): Promise<void> {
  const ref = doc(db, "shops", SHOP_ID, "staffProfiles", profile.username);
  try {
    await updateDoc(ref, {
      displayName: profile.displayName,
      role: profile.role,
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `shops/${SHOP_ID}/staffProfiles/${profile.username}`
    );
  }
}

export async function deleteStaffUserInCloud(username: string): Promise<void> {
  const profileRef = doc(db, "shops", SHOP_ID, "staffProfiles", username);
  const credRef = doc(db, "shops", SHOP_ID, "staffCredentials", username);
  try {
    const batch = writeBatch(db);
    batch.delete(profileRef);
    batch.delete(credRef);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `shops/${SHOP_ID}/staffProfiles/${username}`
    );
  }
}

export async function addAllowedEmailInCloud(
  emailInput: string,
  adminUsername: string
): Promise<void> {
  const email = emailInput.trim().toLowerCase();
  if (!/^[a-zA-Z0-9_.+\-@]+$/.test(email) || !email.includes("@")) {
    throw new Error("সঠিক Google ইমেইল ঠিকানা লিখুন।");
  }
  const ref = doc(db, "shops", SHOP_ID, "allowedEmails", email);
  try {
    await setDoc(ref, {
      email,
      role: "staff",
      addedBy: clampString(adminUsername, 40) || "champak",
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `shops/${SHOP_ID}/allowedEmails/${email}`
    );
  }
}

export async function removeAllowedEmailInCloud(email: string): Promise<void> {
  const ref = doc(db, "shops", SHOP_ID, "allowedEmails", email.toLowerCase());
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `shops/${SHOP_ID}/allowedEmails/${email}`
    );
  }
}

export function subscribeShopData(callbacks: {
  isFirebaseAdmin: boolean;
  onCategories: (categories: string[]) => void;
  onProducts: (products: Product[]) => void;
  onDues: (dues: CustomerDue[]) => void;
  onLedger: (entries: LedgerEntry[]) => void;
  onStaffProfiles: (profiles: StaffProfile[]) => void;
  onAllowedEmails: (emails: AllowedEmailRecord[]) => void;
}): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  const catQ = query(
    collection(db, "shops", SHOP_ID, "categories"),
    limit(200)
  );
  unsubs.push(
    onSnapshot(
      catQ,
      (snap) => {
        const cloudCats = snap.docs
          .map((d) => String(d.data()?.name || "").trim())
          .filter(Boolean);
        const merged = Array.from(
          new Set<string>([...DEFAULT_CATEGORIES, ...cloudCats])
        ).sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
        callbacks.onCategories(merged);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `shops/${SHOP_ID}/categories`
        )
    )
  );

  const prodQ = query(
    collection(db, "shops", SHOP_ID, "products"),
    limit(500)
  );
  unsubs.push(
    onSnapshot(
      prodQ,
      (snap) => {
        const items: Product[] = snap.docs
          .map((d) => {
            const data = d.data();
            const prod: Product = {
              id: d.id,
              category: String(data.category || ""),
              brand: String(data.brand || ""),
              name: String(data.name || ""),
              buyingPrice: Number(data.buyingPrice || 0),
              sellingPrice: Number(data.sellingPrice || 0),
              stock: Number(data.stock || 0),
              reorderThreshold: Number(data.reorderThreshold || 0),
              monthlySalesVelocity: Number(data.monthlySalesVelocity || 0),
              updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
              updatedAt: toIsoString(data.updatedAt),
            };
            if (typeof data.expiryDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.expiryDate)) {
              prod.expiryDate = data.expiryDate;
            }
            if (typeof data.soldThisMonth === "number") {
              prod.soldThisMonth = data.soldThisMonth;
            }
            if (typeof data.aiDemandNote === "string" && data.aiDemandNote) {
              prod.aiDemandNote = data.aiDemandNote;
            }
            if (typeof data.lastSoldBy === "string" && data.lastSoldBy) {
              prod.lastSoldBy = data.lastSoldBy;
            }
            return prod;
          })
          .sort((a, b) =>
            a.name.localeCompare(b.name, "en", { sensitivity: "base" })
          );
        callbacks.onProducts(items);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `shops/${SHOP_ID}/products`
        )
    )
  );

  const duesQ = query(
    collection(db, "shops", SHOP_ID, "customerDues"),
    limit(300)
  );
  unsubs.push(
    onSnapshot(
      duesQ,
      (snap) => {
        const dues: CustomerDue[] = snap.docs
          .map((d) => {
            const data = d.data();
            const history: DueHistoryItem[] = Array.isArray(data.history)
              ? data.history.map((h: Record<string, unknown>) => ({
                  id: String(h.id || ""),
                  date: String(h.date || ""),
                  type: h.type === "payment" ? "payment" : "credit_sale",
                  amount: Number(h.amount || 0),
                  note: String(h.note || ""),
                }))
              : [];
            return {
              id: d.id,
              customerName: String(data.customerName || ""),
              phone: String(data.phone || ""),
              totalDue: Number(data.totalDue || 0),
              lastTransactionDate: String(data.lastTransactionDate || ""),
              history,
              updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
            };
          })
          .sort((a, b) => b.totalDue - a.totalDue);
        callbacks.onDues(dues);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `shops/${SHOP_ID}/customerDues`
        )
    )
  );

  const ledgerQ = query(
    collection(db, "shops", SHOP_ID, "ledgerEntries"),
    orderBy("createdAt", "desc"),
    limit(300)
  );
  unsubs.push(
    onSnapshot(
      ledgerQ,
      (snap) => {
        const entries: LedgerEntry[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            date: String(data.date || toIsoString(data.createdAt)),
            type:
              data.type === "due_collection"
                ? "due_collection"
                : data.type === "expense"
                ? "expense"
                : "cash_sale",
            title: String(data.title || ""),
            partyOrCategory: String(data.partyOrCategory || ""),
            amount: Number(data.amount || 0),
            realizedCost: Number(data.realizedCost || 0),
            note: typeof data.note === "string" ? data.note : undefined,
            soldBy: typeof data.soldBy === "string" ? data.soldBy : undefined,
            productId:
              typeof data.productId === "string" ? data.productId : undefined,
            productName:
              typeof data.productName === "string"
                ? data.productName
                : undefined,
            quantity:
              typeof data.quantity === "number" ? data.quantity : undefined,
          };
        });
        callbacks.onLedger(entries);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `shops/${SHOP_ID}/ledgerEntries`
        )
    )
  );

  const staffQ = query(
    collection(db, "shops", SHOP_ID, "staffProfiles"),
    limit(100)
  );
  unsubs.push(
    onSnapshot(
      staffQ,
      (snap) => {
        const profiles: StaffProfile[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              username: String(data.username || d.id),
              displayName: String(data.displayName || d.id),
              role: (data.role === "admin" ? "admin" : "staff") as StaffRole,
              isActive: data.isActive !== false,
              createdBy: String(data.createdBy || ""),
            };
          })
          .sort((a, b) => a.username.localeCompare(b.username));
        callbacks.onStaffProfiles(profiles);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `shops/${SHOP_ID}/staffProfiles`
        )
    )
  );

  if (callbacks.isFirebaseAdmin) {
    const allowQ = query(
      collection(db, "shops", SHOP_ID, "allowedEmails"),
      limit(100)
    );
    unsubs.push(
      onSnapshot(
        allowQ,
        (snap) => {
          const emails: AllowedEmailRecord[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              email: String(data.email || d.id),
              role: "staff" as const,
              addedBy: String(data.addedBy || ""),
            };
          });
          callbacks.onAllowedEmails(emails);
        },
        (err) =>
          handleFirestoreError(
            err,
            OperationType.LIST,
            `shops/${SHOP_ID}/allowedEmails`
          )
      )
    );
  } else {
    callbacks.onAllowedEmails([]);
  }

  return () => {
    unsubs.forEach((u) => u());
  };
}

export async function addCategoryInCloud(
  categoryName: string,
  operatorUsername: string
): Promise<void> {
  const cleanName = clampString(categoryName, 80);
  if (!cleanName) return;
  const catId = sanitizeDocId(cleanName.toLowerCase(), "cat");
  const ref = doc(db, "shops", SHOP_ID, "categories", catId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) return;
    await setDoc(ref, {
      name: cleanName,
      createdBy: clampString(operatorUsername, 40) || "staff",
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `shops/${SHOP_ID}/categories/${catId}`
    );
  }
}

function buildFirestoreProductPayload(
  productData: Omit<Product, "id" | "updatedAt">,
  operatorUsername: string
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    category: clampString(productData.category, 80) || "Uncategorized",
    brand: clampString(productData.brand, 80) || "Generic",
    name: clampString(productData.name, 140) || "Unnamed Product",
    buyingPrice: Math.max(0, Number(productData.buyingPrice) || 0),
    sellingPrice: Math.max(0, Number(productData.sellingPrice) || 0),
    stock: Math.max(0, Number(productData.stock) || 0),
    reorderThreshold: Math.max(0, Number(productData.reorderThreshold) || 0),
    monthlySalesVelocity: Math.max(
      0,
      Number(productData.monthlySalesVelocity) || 0
    ),
    updatedBy: clampString(operatorUsername, 40) || "staff",
    updatedAt: serverTimestamp(),
  };

  const cleanExpiry = (productData.expiryDate || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanExpiry)) {
    payload.expiryDate = cleanExpiry;
  }
  if (typeof productData.soldThisMonth === "number" && productData.soldThisMonth >= 0) {
    payload.soldThisMonth = productData.soldThisMonth;
  }
  if (productData.aiDemandNote && productData.aiDemandNote.trim()) {
    payload.aiDemandNote = clampString(productData.aiDemandNote, 120);
  }
  if (productData.lastSoldBy && productData.lastSoldBy.trim()) {
    payload.lastSoldBy = clampString(productData.lastSoldBy, 40);
  }

  return payload;
}

export async function saveProductInCloud(
  productData: Omit<Product, "id" | "updatedAt">,
  operatorUsername: string,
  existingId?: string
): Promise<void> {
  const categoryName = clampString(productData.category, 80);
  if (categoryName) {
    await addCategoryInCloud(categoryName, operatorUsername);
  }

  const prodId = existingId
    ? sanitizeDocId(existingId, "prd")
    : generateUniqueDocId("prd");
  const ref = doc(db, "shops", SHOP_ID, "products", prodId);
  const payload = buildFirestoreProductPayload(productData, operatorUsername);

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(
      err,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      `shops/${SHOP_ID}/products/${prodId}`
    );
  }
}

export async function adjustStockInCloud(
  product: Product,
  delta: number,
  operatorUsername: string
): Promise<void> {
  const ref = doc(db, "shops", SHOP_ID, "products", product.id);
  const nextStock = Math.max(0, product.stock + delta);
  try {
    await updateDoc(ref, {
      stock: nextStock,
      updatedBy: clampString(operatorUsername, 40) || "staff",
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `shops/${SHOP_ID}/products/${product.id}`
    );
  }
}

export async function deleteProductInCloud(productId: string): Promise<void> {
  const ref = doc(db, "shops", SHOP_ID, "products", productId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `shops/${SHOP_ID}/products/${productId}`
    );
  }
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
  const now = new Date().toISOString();
  const seller = clampString(params.operatorUsername, 40) || "staff";
  const totalBill = params.unitPrice * params.quantity;
  const totalCost = params.product.buyingPrice * params.quantity;
  const dueAmount = Math.max(0, totalBill - params.paidNow);
  const paidRatio = totalBill > 0 ? params.paidNow / totalBill : 1;
  const realizedCostNow = Math.round(totalCost * paidRatio);

  const batch = writeBatch(db);

  // 1. Update product stock & lastSoldBy
  const productRef = doc(db, "shops", SHOP_ID, "products", params.product.id);
  const nextSoldThisMonth = (params.product.soldThisMonth || 0) + params.quantity;
  batch.update(productRef, {
    stock: Math.max(0, params.product.stock - params.quantity),
    soldThisMonth: nextSoldThisMonth,
    monthlySalesVelocity: Math.max(
      params.product.monthlySalesVelocity,
      nextSoldThisMonth
    ),
    lastSoldBy: seller,
    updatedBy: seller,
    updatedAt: serverTimestamp(),
  });

  // 2. Create Ledger Entry if cash received
  if (params.paidNow > 0) {
    const ledgerId = generateUniqueDocId("ldg");
    const ledgerRef = doc(db, "shops", SHOP_ID, "ledgerEntries", ledgerId);
    const title = clampString(
      `${params.product.name} × ${params.quantity}${
        dueAmount > 0 ? " (নগদ অংশ)" : ""
      }`,
      160
    );
    batch.set(ledgerRef, {
      date: now,
      type: "cash_sale",
      title,
      partyOrCategory: clampString(params.customerName, 100) || "নগদ ক্রেতা",
      amount: params.paidNow,
      realizedCost: realizedCostNow,
      note: clampString(
        dueAmount > 0
          ? `মোট ${formatINR(totalBill)}, বাকি ${formatINR(dueAmount)}`
          : "পুরো নগদ বিক্রি",
        200
      ),
      soldBy: seller,
      productId: clampString(params.product.id, 128),
      productName: clampString(params.product.name, 140),
      quantity: params.quantity,
      createdAt: serverTimestamp(),
    });
  }

  // 3. Create or update Customer Due if credit sale
  if (params.paymentMode === "credit" && dueAmount > 0) {
    const existingDue = params.customerDues.find(
      (c) =>
        (params.phone && c.phone === params.phone) ||
        c.customerName.toLowerCase() === params.customerName.toLowerCase()
    );
    const dueNote = clampString(
      `${params.product.name} × ${params.quantity} (মোট ${formatINR(
        totalBill
      )}, জমা ${formatINR(params.paidNow)}) (${seller})`,
      200
    );
    const newHistoryItem: DueHistoryItem = {
      id: generateUniqueDocId("dh"),
      date: now,
      type: "credit_sale",
      amount: dueAmount,
      note: dueNote,
    };

    if (existingDue) {
      const dueRef = doc(db, "shops", SHOP_ID, "customerDues", existingDue.id);
      batch.update(dueRef, {
        customerName: existingDue.customerName,
        phone: clampString(params.phone || existingDue.phone, 30),
        totalDue: existingDue.totalDue + dueAmount,
        lastTransactionDate: now,
        history: [newHistoryItem, ...existingDue.history].slice(0, 100),
        updatedBy: seller,
        updatedAt: serverTimestamp(),
      });
    } else {
      const dueId = generateUniqueDocId("due");
      const dueRef = doc(db, "shops", SHOP_ID, "customerDues", dueId);
      batch.set(dueRef, {
        customerName: clampString(params.customerName, 100) || "কাস্টমার",
        phone: clampString(params.phone, 30),
        totalDue: dueAmount,
        lastTransactionDate: now,
        history: [newHistoryItem],
        updatedBy: seller,
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
    return { dueAmount, totalBill };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${SHOP_ID}/sales`);
  }
}

export async function receiveDuePaymentInCloud(params: {
  customer: CustomerDue;
  amount: number;
  note: string;
  operatorUsername: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const seller = clampString(params.operatorUsername, 40) || "staff";
  const estimatedRealizedCost = Math.round(params.amount * 0.65);

  const batch = writeBatch(db);
  const dueRef = doc(db, "shops", SHOP_ID, "customerDues", params.customer.id);
  const newHistory: DueHistoryItem = {
    id: generateUniqueDocId("dh"),
    date: now,
    type: "payment",
    amount: params.amount,
    note: clampString(`${params.note} (${seller})`, 200),
  };
  batch.update(dueRef, {
    totalDue: Math.max(0, params.customer.totalDue - params.amount),
    lastTransactionDate: now,
    history: [newHistory, ...params.customer.history].slice(0, 100),
    updatedBy: seller,
    updatedAt: serverTimestamp(),
  });

  const ledgerId = generateUniqueDocId("ldg");
  const ledgerRef = doc(db, "shops", SHOP_ID, "ledgerEntries", ledgerId);
  batch.set(ledgerRef, {
    date: now,
    type: "due_collection",
    title: clampString(`বাকি আদায় — ${params.customer.customerName}`, 160),
    partyOrCategory: clampString(params.customer.customerName, 100),
    amount: params.amount,
    realizedCost: estimatedRealizedCost,
    note: clampString(params.note, 200),
    soldBy: seller,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `shops/${SHOP_ID}/customerDues/${params.customer.id}`
    );
  }
}

export async function addExpenseInCloud(params: {
  title: string;
  category: string;
  amount: number;
  note: string;
  operatorUsername: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const seller = clampString(params.operatorUsername, 40) || "staff";
  const ledgerId = generateUniqueDocId("ldg");
  const ref = doc(db, "shops", SHOP_ID, "ledgerEntries", ledgerId);
  try {
    await setDoc(ref, {
      date: now,
      type: "expense",
      title: clampString(params.title, 160),
      partyOrCategory: clampString(params.category, 100),
      amount: params.amount,
      realizedCost: 0,
      note: clampString(params.note, 200),
      soldBy: seller,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `shops/${SHOP_ID}/ledgerEntries/${ledgerId}`
    );
  }
}

export async function deleteLedgerEntryInCloud(entryId: string): Promise<void> {
  const ref = doc(db, "shops", SHOP_ID, "ledgerEntries", entryId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `shops/${SHOP_ID}/ledgerEntries/${entryId}`
    );
  }
}

export async function updateAiVelocitiesInCloud(
  products: Product[],
  predictions: Array<{
    id: string;
    estimatedMonthlySales: number;
    demandNote: string;
  }>,
  operatorUsername: string
): Promise<void> {
  const seller = clampString(operatorUsername, 40) || "staff";
  const map = new Map(predictions.map((p) => [p.id, p]));
  const toUpdate = products.filter((p) => map.has(p.id));
  if (toUpdate.length === 0) return;

  try {
    for (let i = 0; i < toUpdate.length; i += 400) {
      const chunk = toUpdate.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const prod of chunk) {
        const pred = map.get(prod.id)!;
        const ref = doc(db, "shops", SHOP_ID, "products", prod.id);
        const nextVel = Math.max(
          prod.soldThisMonth || 0,
          Math.round(Number(pred.estimatedMonthlySales) || prod.monthlySalesVelocity)
        );
        const payload: Record<string, unknown> = {
          monthlySalesVelocity: nextVel,
          updatedBy: seller,
          updatedAt: serverTimestamp(),
        };
        if (pred.demandNote && pred.demandNote.trim()) {
          payload.aiDemandNote = clampString(pred.demandNote, 120);
        }
        batch.update(ref, payload);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${SHOP_ID}/products`);
  }
}

export async function importShopDataToCloud(
  data: ShopDataState,
  operatorUsername: string
): Promise<void> {
  const seller = clampString(operatorUsername, 40) || "staff";
  const ops: Array<{
    ref: ReturnType<typeof doc>;
    payload: Record<string, unknown>;
  }> = [];

  const [existingCatSnap, existingLedgerSnap] = await Promise.all([
    getDocs(query(collection(db, "shops", SHOP_ID, "categories"), limit(200))),
    getDocs(
      query(collection(db, "shops", SHOP_ID, "ledgerEntries"), limit(500))
    ),
  ]);
  const existingCatIds = new Set(existingCatSnap.docs.map((d) => d.id));
  const existingLedgerIds = new Set(existingLedgerSnap.docs.map((d) => d.id));

  for (const cat of data.categories) {
    const clean = clampString(cat, 80);
    if (!clean) continue;
    const catId = sanitizeDocId(clean.toLowerCase(), "cat");
    if (existingCatIds.has(catId)) continue;
    existingCatIds.add(catId);
    ops.push({
      ref: doc(db, "shops", SHOP_ID, "categories", catId),
      payload: {
        name: clean,
        createdBy: seller,
        createdAt: serverTimestamp(),
      },
    });
  }

  for (const p of data.products) {
    const prodId = sanitizeDocId(p.id || generateUniqueDocId("prd"), "prd");
    ops.push({
      ref: doc(db, "shops", SHOP_ID, "products", prodId),
      payload: buildFirestoreProductPayload(
        {
          category: p.category,
          brand: p.brand,
          name: p.name,
          buyingPrice: p.buyingPrice,
          sellingPrice: p.sellingPrice,
          stock: p.stock,
          reorderThreshold: p.reorderThreshold,
          monthlySalesVelocity: p.monthlySalesVelocity,
          expiryDate: p.expiryDate,
          soldThisMonth: p.soldThisMonth,
          aiDemandNote: p.aiDemandNote,
          lastSoldBy: p.lastSoldBy,
        },
        p.updatedBy || seller
      ),
    });
  }

  for (const due of data.customerDues) {
    const dueId = sanitizeDocId(due.id || generateUniqueDocId("due"), "due");
    ops.push({
      ref: doc(db, "shops", SHOP_ID, "customerDues", dueId),
      payload: {
        customerName: clampString(due.customerName, 100) || "কাস্টমার",
        phone: clampString(due.phone, 30),
        totalDue: Math.max(0, Number(due.totalDue) || 0),
        lastTransactionDate:
          clampString(due.lastTransactionDate, 40) || new Date().toISOString(),
        history: (Array.isArray(due.history) ? due.history : []).slice(0, 100),
        updatedBy: clampString(due.updatedBy || seller, 40),
        updatedAt: serverTimestamp(),
      },
    });
  }

  for (const entry of data.ledgerEntries) {
    const ldgId = sanitizeDocId(entry.id || generateUniqueDocId("ldg"), "ldg");
    if (existingLedgerIds.has(ldgId)) continue;
    existingLedgerIds.add(ldgId);
    const payload: Record<string, unknown> = {
      date: clampString(entry.date, 40) || new Date().toISOString(),
      type: entry.type,
      title: clampString(entry.title, 160) || "লেনদেন",
      partyOrCategory: clampString(entry.partyOrCategory, 100) || "অন্যান্য",
      amount: Math.max(0, Number(entry.amount) || 0),
      realizedCost: Math.max(0, Number(entry.realizedCost) || 0),
      soldBy: clampString(entry.soldBy || seller, 40),
      createdAt: serverTimestamp(),
    };
    if (entry.note) payload.note = clampString(entry.note, 200);
    if (entry.productId) payload.productId = clampString(entry.productId, 128);
    if (entry.productName) payload.productName = clampString(entry.productName, 140);
    if (typeof entry.quantity === "number" && entry.quantity >= 0) {
      payload.quantity = entry.quantity;
    }
    ops.push({
      ref: doc(db, "shops", SHOP_ID, "ledgerEntries", ldgId),
      payload,
    });
  }

  try {
    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of ops.slice(i, i + 400)) {
        batch.set(item.ref, item.payload);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${SHOP_ID}/import`);
  }
}

export async function seedSampleInventoryInCloud(
  operatorUsername: string
): Promise<void> {
  await importShopDataToCloud(INITIAL_SHOP_DATA, operatorUsername);
}

export async function insertRandomMockDataInCloud(
  operatorUsername: string
): Promise<{ productsCount: number; duesCount: number; ledgerCount: number }> {
  const mockData = generateRandomMockShopData(operatorUsername);
  await importShopDataToCloud(mockData, operatorUsername);
  return {
    productsCount: mockData.products.length,
    duesCount: mockData.customerDues.length,
    ledgerCount: mockData.ledgerEntries.length,
  };
}

export async function resetAllShopDataInCloud(): Promise<void> {
  const collectionNames = [
    "products",
    "customerDues",
    "ledgerEntries",
    "categories",
  ] as const;

  try {
    localStorage.removeItem("roop_o_lekhoni_shop_v1");
  } catch {
    // Ignore storage access errors
  }

  try {
    for (const colName of collectionNames) {
      while (true) {
        const snap = await getDocsFromServer(
          query(collection(db, "shops", SHOP_ID, colName), limit(400))
        );
        if (snap.empty) break;
        const batch = writeBatch(db);
        for (const docSnap of snap.docs) {
          batch.delete(docSnap.ref);
        }
        await batch.commit();
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `shops/${SHOP_ID}/reset`);
  }
}
