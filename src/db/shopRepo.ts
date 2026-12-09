import crypto from "crypto";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "./index.ts";
import {
  allowedEmails,
  categories,
  customerDues,
  dueHistoryItems,
  ledgerEntries,
  products,
  shopMeta,
  staffUsers,
} from "./schema.ts";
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
} from "../types.ts";
import { generateRandomMockShopData } from "../data/mockTestData.ts";

function sanitizeId(raw: string, prefix = "id"): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return (
    cleaned ||
    `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  );
}

function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function clampString(val: unknown, maxLen: number): string {
  return String(val ?? "").trim().slice(0, maxLen);
}

function clampNumber(val: unknown, min = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.round(num));
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPassword(password: string): { passwordHash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { passwordHash, salt };
}

function verifyPasswordHash(
  password: string,
  passwordHash: string,
  salt: string
): boolean {
  if (!passwordHash || !salt || passwordHash.length < 32 || salt.length < 16) {
    return false;
  }
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(passwordHash, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export async function ensureDefaultCategoriesSeeded(actor: string): Promise<void> {
  try {
    const sentinel = await db
      .select()
      .from(shopMeta)
      .where(eq(shopMeta.key, "seeded_default_categories"))
      .limit(1);

    if (sentinel.length > 0) return;

    await db.transaction(async (tx) => {
      for (const catName of DEFAULT_CATEGORIES) {
        await tx
          .insert(categories)
          .values({
            id: sanitizeId(catName, "cat"),
            name: catName,
            createdBy: actor || "system",
          })
          .onConflictDoNothing({ target: categories.name });
      }
      await tx
        .insert(shopMeta)
        .values({
          key: "seeded_default_categories",
          value: "true",
        })
        .onConflictDoNothing({ target: shopMeta.key });
    });
  } catch (error) {
    console.error("Failed to seed default categories:", error);
    throw new Error("ক্যাটাগরি প্রস্তুত করতে সমস্যা হয়েছে।", { cause: error });
  }
}

export async function getAdminSetupStatus(defaultAdminId = "champak") {
  try {
    const envAdminId = (process.env.ADMIN_ID || defaultAdminId).trim() || "champak";
    const hasEnvAdmin = Boolean(
      process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length > 0
    );
    const existing = await db
      .select({ username: staffUsers.username })
      .from(staffUsers)
      .where(eq(staffUsers.username, envAdminId))
      .limit(1);

    return {
      hasEnvAdmin,
      adminId: envAdminId,
      hasStoredAdminCred: existing.length > 0,
    };
  } catch (error) {
    console.error("getAdminSetupStatus failed:", error);
    throw new Error("অ্যাডমিন স্ট্যাটাস যাচাই করা যায়নি।", { cause: error });
  }
}

export async function verifyOperatorCredentials(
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
    const envAdminId = (process.env.ADMIN_ID || "champak").trim() || "champak";
    const envAdminPass = process.env.ADMIN_PASSWORD || "";

    const rows = await db
      .select()
      .from(staffUsers)
      .where(eq(staffUsers.username, username))
      .limit(1);

    if (rows.length > 0) {
      const user = rows[0];
      if (!user.isActive) {
        return {
          ok: false,
          error: "এই ইউজার অ্যাকাউন্টটি অ্যাডমিন দ্বারা নিষ্ক্রিয় করা হয়েছে।",
        };
      }
      const matchesStored = verifyPasswordHash(
        password,
        user.passwordHash,
        user.salt
      );
      const matchesEnvOverride =
        envAdminPass.length > 0 &&
        username === envAdminId &&
        timingSafeEqualString(password, envAdminPass);

      if (!matchesStored && !matchesEnvOverride) {
        return {
          ok: false,
          error: "ইউজার আইডি বা পাসওয়ার্ড ভুল হয়েছে।",
        };
      }

      return {
        ok: true,
        profile: {
          username: user.username,
          displayName: user.displayName,
          role: user.role === "admin" ? "admin" : "staff",
          isActive: user.isActive,
          createdBy: user.createdBy,
        },
      };
    }

    if (
      envAdminPass.length > 0 &&
      username === envAdminId &&
      timingSafeEqualString(password, envAdminPass)
    ) {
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
      error: "ইউজার আইডি বা পাসওয়ার্ড ভুল হয়েছে।",
    };
  } catch (error) {
    console.error("verifyOperatorCredentials failed:", error);
    throw new Error("লগইন যাচাই করতে সমস্যা হয়েছে।", { cause: error });
  }
}

export async function createStaffUser(params: {
  username: string;
  displayName: string;
  password: string;
  role: StaffRole;
  adminUsername: string;
}): Promise<StaffProfile> {
  const username = params.username.trim();
  const displayName = clampString(params.displayName, 80) || username;
  const adminUsername = clampString(params.adminUsername, 40) || "champak";

  if (!/^[a-zA-Z0-9_.-]{2,40}$/.test(username)) {
    throw new Error(
      "ইউজার আইডি ২-৪০ অক্ষরের মধ্যে হতে হবে (শুধুমাত্র a-z, 0-9, _ বা - ব্যবহার করুন)।"
    );
  }
  if (params.password.length < 4 || params.password.length > 128) {
    throw new Error("পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।");
  }

  try {
    const existing = await db
      .select({ username: staffUsers.username })
      .from(staffUsers)
      .where(eq(staffUsers.username, username))
      .limit(1);

    if (existing.length > 0) {
      throw new Error(`"${username}" আইডি আগে থেকেই তৈরি করা আছে।`);
    }

    const { passwordHash, salt } = hashPassword(params.password);
    const role: StaffRole = params.role === "admin" ? "admin" : "staff";

    await db.insert(staffUsers).values({
      username,
      displayName,
      role,
      isActive: true,
      passwordHash,
      salt,
      createdBy: adminUsername,
    });

    return {
      username,
      displayName,
      role,
      isActive: true,
      createdBy: adminUsername,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes("আগে থেকেই")) {
      throw error;
    }
    console.error("createStaffUser failed:", error);
    throw new Error("নতুন ইউজার তৈরি করা যায়নি।", { cause: error });
  }
}

export async function resetStaffPassword(params: {
  username: string;
  newPassword: string;
}): Promise<void> {
  const username = params.username.trim();
  if (params.newPassword.length < 4 || params.newPassword.length > 128) {
    throw new Error("নতুন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।");
  }

  try {
    const { passwordHash, salt } = hashPassword(params.newPassword);
    const updated = await db
      .update(staffUsers)
      .set({
        passwordHash,
        salt,
        updatedAt: new Date(),
      })
      .where(eq(staffUsers.username, username))
      .returning({ username: staffUsers.username });

    if (updated.length === 0) {
      throw new Error("ইউজার খুঁজে পাওয়া যায়নি।");
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("খুঁজে পাওয়া যায়নি")) {
      throw error;
    }
    console.error("resetStaffPassword failed:", error);
    throw new Error("পাসওয়ার্ড রিসেট করা যায়নি।", { cause: error });
  }
}

export async function toggleStaffActive(
  username: string,
  nextActive: boolean
): Promise<void> {
  try {
    await db
      .update(staffUsers)
      .set({
        isActive: nextActive,
        updatedAt: new Date(),
      })
      .where(eq(staffUsers.username, username.trim()));
  } catch (error) {
    console.error("toggleStaffActive failed:", error);
    throw new Error("ইউজার স্ট্যাটাস পরিবর্তন করা যায়নি।", { cause: error });
  }
}

export async function deleteStaffUser(username: string): Promise<void> {
  try {
    await db.delete(staffUsers).where(eq(staffUsers.username, username.trim()));
  } catch (error) {
    console.error("deleteStaffUser failed:", error);
    throw new Error("ইউজার মুছে ফেলা যায়নি।", { cause: error });
  }
}

export async function addAllowedEmail(
  emailInput: string,
  addedBy: string
): Promise<void> {
  const email = emailInput.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("সঠিক Google ইমেইল ঠিকানা লিখুন।");
  }

  try {
    await db
      .insert(allowedEmails)
      .values({
        email,
        role: "staff",
        addedBy: clampString(addedBy, 40) || "admin",
      })
      .onConflictDoNothing({ target: allowedEmails.email });
  } catch (error) {
    console.error("addAllowedEmail failed:", error);
    throw new Error("ইমেইল যোগ করা যায়নি।", { cause: error });
  }
}

export async function removeAllowedEmail(emailInput: string): Promise<void> {
  try {
    await db
      .delete(allowedEmails)
      .where(eq(allowedEmails.email, emailInput.trim().toLowerCase()));
  } catch (error) {
    console.error("removeAllowedEmail failed:", error);
    throw new Error("ইমেইল সরানো যায়নি।", { cause: error });
  }
}

export async function fetchFullShopSnapshot(
  isFirebaseAdmin: boolean,
  actor: string
): Promise<{
  shopData: ShopDataState;
  staffProfiles: StaffProfile[];
  allowedEmails: AllowedEmailRecord[];
}> {
  try {
    await ensureDefaultCategoriesSeeded(actor);

    const [catRows, prodRows, dueRows, historyRows, ledgerRows] =
      await Promise.all([
        db.select().from(categories).orderBy(asc(categories.name)),
        db.select().from(products).orderBy(asc(products.name)),
        db.select().from(customerDues).orderBy(desc(customerDues.totalDue)),
        db
          .select()
          .from(dueHistoryItems)
          .orderBy(desc(dueHistoryItems.date), desc(dueHistoryItems.createdAt)),
        db
          .select()
          .from(ledgerEntries)
          .orderBy(desc(ledgerEntries.date), desc(ledgerEntries.createdAt)),
      ]);

    const historyByDue = new Map<string, DueHistoryItem[]>();
    for (const h of historyRows) {
      const list = historyByDue.get(h.dueId) || [];
      list.push({
        id: h.id,
        date: h.date,
        type: h.type === "payment" ? "payment" : "credit_sale",
        amount: h.amount,
        note: h.note,
      });
      historyByDue.set(h.dueId, list);
    }

    const mappedProducts: Product[] = prodRows.map((p) => ({
      id: p.id,
      category: p.category,
      brand: p.brand,
      name: p.name,
      buyingPrice: p.buyingPrice,
      sellingPrice: p.sellingPrice,
      stock: p.stock,
      reorderThreshold: p.reorderThreshold,
      monthlySalesVelocity: p.monthlySalesVelocity,
      expiryDate: p.expiryDate || undefined,
      soldThisMonth: p.soldThisMonth ?? undefined,
      aiDemandNote: p.aiDemandNote || undefined,
      lastSoldBy: p.lastSoldBy || undefined,
      updatedBy: p.updatedBy,
      updatedAt: p.updatedAt.toISOString(),
    }));

    const mappedDues: CustomerDue[] = dueRows.map((d) => ({
      id: d.id,
      customerName: d.customerName,
      phone: d.phone,
      totalDue: d.totalDue,
      lastTransactionDate: d.lastTransactionDate,
      history: historyByDue.get(d.id) || [],
      updatedBy: d.updatedBy,
    }));

    const mappedLedger: LedgerEntry[] = ledgerRows.map((l) => ({
      id: l.id,
      date: l.date,
      type:
        l.type === "due_collection"
          ? "due_collection"
          : l.type === "expense"
          ? "expense"
          : "cash_sale",
      title: l.title,
      partyOrCategory: l.partyOrCategory,
      amount: l.amount,
      realizedCost: l.realizedCost,
      note: l.note || undefined,
      soldBy: l.soldBy,
      productId: l.productId || undefined,
      productName: l.productName || undefined,
      quantity: l.quantity ?? undefined,
    }));

    const catList =
      catRows.length > 0
        ? catRows.map((c) => c.name)
        : [...DEFAULT_CATEGORIES];

    let staffList: StaffProfile[] = [];
    let emailList: AllowedEmailRecord[] = [];
    if (isFirebaseAdmin) {
      const [staffRows, emailRows] = await Promise.all([
        db
          .select({
            username: staffUsers.username,
            displayName: staffUsers.displayName,
            role: staffUsers.role,
            isActive: staffUsers.isActive,
            createdBy: staffUsers.createdBy,
          })
          .from(staffUsers)
          .orderBy(asc(staffUsers.username)),
        db.select().from(allowedEmails).orderBy(asc(allowedEmails.email)),
      ]);

      staffList = staffRows.map((s) => ({
        username: s.username,
        displayName: s.displayName,
        role: s.role === "admin" ? "admin" : "staff",
        isActive: s.isActive,
        createdBy: s.createdBy,
      }));
      emailList = emailRows.map((e) => ({
        email: e.email,
        role: "staff",
        addedBy: e.addedBy,
      }));
    }

    return {
      shopData: {
        categories: catList,
        products: mappedProducts,
        customerDues: mappedDues,
        ledgerEntries: mappedLedger,
      },
      staffProfiles: staffList,
      allowedEmails: emailList,
    };
  } catch (error) {
    console.error("fetchFullShopSnapshot failed:", error);
    throw new Error("দোকানের তথ্য লোড করতে সমস্যা হয়েছে।", { cause: error });
  }
}

export async function addCategory(
  categoryName: string,
  operatorUsername: string
): Promise<void> {
  const cleanName = clampString(categoryName, 80);
  if (!cleanName) return;

  try {
    await db
      .insert(categories)
      .values({
        id: sanitizeId(cleanName, "cat"),
        name: cleanName,
        createdBy: clampString(operatorUsername, 40) || "staff",
      })
      .onConflictDoNothing({ target: categories.name });
  } catch (error) {
    console.error("addCategory failed:", error);
    throw new Error("ক্যাটাগরি যোগ করতে সমস্যা হয়েছে।", { cause: error });
  }
}

export async function saveProduct(
  productData: Omit<Product, "id" | "updatedAt">,
  operatorUsername: string,
  existingId?: string
): Promise<void> {
  const actor = clampString(operatorUsername, 40) || "staff";
  const id = existingId || uniqueId("prd");
  const cleanExpiry =
    typeof productData.expiryDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(productData.expiryDate.trim())
      ? productData.expiryDate.trim()
      : null;

  try {
    await db.transaction(async (tx) => {
      const catName = clampString(productData.category, 80) || "General";
      await tx
        .insert(categories)
        .values({
          id: sanitizeId(catName, "cat"),
          name: catName,
          createdBy: actor,
        })
        .onConflictDoNothing({ target: categories.name });

      await tx
        .insert(products)
        .values({
          id,
          category: catName,
          brand: clampString(productData.brand, 80) || "Generic",
          name: clampString(productData.name, 140) || "Unnamed",
          buyingPrice: clampNumber(productData.buyingPrice, 0),
          sellingPrice: clampNumber(productData.sellingPrice, 0),
          stock: clampNumber(productData.stock, 0),
          reorderThreshold: clampNumber(productData.reorderThreshold, 0),
          monthlySalesVelocity: clampNumber(productData.monthlySalesVelocity, 0),
          expiryDate: cleanExpiry,
          soldThisMonth: clampNumber(productData.soldThisMonth ?? 0, 0),
          aiDemandNote: productData.aiDemandNote
            ? clampString(productData.aiDemandNote, 120)
            : null,
          lastSoldBy: productData.lastSoldBy
            ? clampString(productData.lastSoldBy, 40)
            : null,
          updatedBy: actor,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: products.id,
          set: {
            category: catName,
            brand: clampString(productData.brand, 80) || "Generic",
            name: clampString(productData.name, 140) || "Unnamed",
            buyingPrice: clampNumber(productData.buyingPrice, 0),
            sellingPrice: clampNumber(productData.sellingPrice, 0),
            stock: clampNumber(productData.stock, 0),
            reorderThreshold: clampNumber(productData.reorderThreshold, 0),
            monthlySalesVelocity: clampNumber(
              productData.monthlySalesVelocity,
              0
            ),
            expiryDate: cleanExpiry,
            soldThisMonth: clampNumber(productData.soldThisMonth ?? 0, 0),
            aiDemandNote: productData.aiDemandNote
              ? clampString(productData.aiDemandNote, 120)
              : null,
            lastSoldBy: productData.lastSoldBy
              ? clampString(productData.lastSoldBy, 40)
              : null,
            updatedBy: actor,
            updatedAt: new Date(),
          },
        });
    });
  } catch (error) {
    console.error("saveProduct failed:", error);
    throw new Error("পণ্য সংরক্ষণ করতে সমস্যা হয়েছে।", { cause: error });
  }
}

export async function adjustStock(
  productId: string,
  delta: number,
  operatorUsername: string
): Promise<void> {
  const actor = clampString(operatorUsername, 40) || "staff";
  try {
    await db
      .update(products)
      .set({
        stock: sql`GREATEST(0, ${products.stock} + ${Math.round(delta)})`,
        updatedBy: actor,
        updatedAt: new Date(),
      })
      .where(eq(products.id, productId));
  } catch (error) {
    console.error("adjustStock failed:", error);
    throw new Error("স্টক আপডেট করতে সমস্যা হয়েছে।", { cause: error });
  }
}

export async function deleteProduct(productId: string): Promise<void> {
  try {
    await db.delete(products).where(eq(products.id, productId));
  } catch (error) {
    console.error("deleteProduct failed:", error);
    throw new Error("পণ্য মুছতে সমস্যা হয়েছে।", { cause: error });
  }
}

export async function recordSale(params: {
  productId: string;
  quantity: number;
  unitPrice: number;
  paymentMode: "cash" | "credit";
  customerName: string;
  phone: string;
  paidNow: number;
  operatorUsername: string;
}): Promise<{ dueAmount: number; totalBill: number }> {
  const actor = clampString(params.operatorUsername, 40) || "staff";
  const nowIso = new Date().toISOString();
  const safeQty = Math.max(1, Math.round(params.quantity));
  const safeUnitPrice = Math.max(0, Math.round(params.unitPrice));
  const totalBill = safeQty * safeUnitPrice;
  const safePaid =
    params.paymentMode === "cash"
      ? totalBill
      : Math.min(Math.max(0, Math.round(params.paidNow)), totalBill);
  const dueAmount = Math.max(0, totalBill - safePaid);

  try {
    await db.transaction(async (tx) => {
      const prodRows = await tx
        .select()
        .from(products)
        .where(eq(products.id, params.productId))
        .limit(1);

      if (prodRows.length === 0) {
        throw new Error("পণ্যটি খুঁজে পাওয়া যায়নি।");
      }

      const product = prodRows[0];
      const totalCost = product.buyingPrice * safeQty;
      const newStock = Math.max(0, product.stock - safeQty);
      const newSoldThisMonth = (product.soldThisMonth || 0) + safeQty;
      const newVelocity = Math.max(
        product.monthlySalesVelocity,
        newSoldThisMonth
      );

      await tx
        .update(products)
        .set({
          stock: newStock,
          soldThisMonth: newSoldThisMonth,
          monthlySalesVelocity: newVelocity,
          lastSoldBy: actor,
          updatedBy: actor,
          updatedAt: new Date(),
        })
        .where(eq(products.id, product.id));

      if (safePaid > 0) {
        const cashShareCost =
          totalBill > 0 ? Math.round((totalCost * safePaid) / totalBill) : 0;
        const partyLabel =
          params.paymentMode === "credit"
            ? clampString(params.customerName, 100) || "বাকি ক্রেতা"
            : clampString(params.customerName, 100) || "নগদ ক্রেতা";

        await tx.insert(ledgerEntries).values({
          id: uniqueId("ldg"),
          date: nowIso,
          type: "cash_sale",
          title:
            dueAmount > 0
              ? `${product.name} × ${safeQty} (নগদ জমা)`
              : `${product.name} × ${safeQty}`,
          partyOrCategory: partyLabel,
          amount: safePaid,
          realizedCost: cashShareCost,
          note:
            dueAmount > 0
              ? `মোট বিল ₹${totalBill}, বাকি ₹${dueAmount} (${actor})`
              : `পুরো নগদ বিক্রি (${actor})`,
          soldBy: actor,
          productId: product.id,
          productName: product.name,
          quantity: safeQty,
        });
      }

      if (dueAmount > 0) {
        const cleanCustomer =
          clampString(params.customerName, 100) || "অজানা ক্রেতা";
        const cleanPhone = clampString(params.phone, 30);

        const allDues = await tx.select().from(customerDues);
        const existingDue = allDues.find(
          (c) =>
            c.customerName.trim().toLowerCase() ===
              cleanCustomer.toLowerCase() &&
            (!cleanPhone || !c.phone || c.phone.trim() === cleanPhone)
        );

        const dueItemId = uniqueId("dh");
        const dueNote = `${product.name} × ${safeQty} (মোট ₹${totalBill}, জমা ₹${safePaid}) [${actor}]`;

        if (existingDue) {
          await tx
            .update(customerDues)
            .set({
              phone: existingDue.phone || cleanPhone,
              totalDue: existingDue.totalDue + dueAmount,
              lastTransactionDate: nowIso,
              updatedBy: actor,
              updatedAt: new Date(),
            })
            .where(eq(customerDues.id, existingDue.id));

          await tx.insert(dueHistoryItems).values({
            id: dueItemId,
            dueId: existingDue.id,
            date: nowIso,
            type: "credit_sale",
            amount: dueAmount,
            note: dueNote,
          });
        } else {
          const newDueId = uniqueId("due");
          await tx.insert(customerDues).values({
            id: newDueId,
            customerName: cleanCustomer,
            phone: cleanPhone,
            totalDue: dueAmount,
            lastTransactionDate: nowIso,
            updatedBy: actor,
          });

          await tx.insert(dueHistoryItems).values({
            id: dueItemId,
            dueId: newDueId,
            date: nowIso,
            type: "credit_sale",
            amount: dueAmount,
            note: dueNote,
          });
        }
      }
    });

    return { dueAmount, totalBill };
  } catch (error) {
    console.error("recordSale failed:", error);
    throw new Error("বিক্রি নথিভুক্ত করতে সমস্যা হয়েছে।", { cause: error });
  }
}

export async function receiveDuePayment(params: {
  customerId: string;
  amount: number;
  note: string;
  operatorUsername: string;
}): Promise<void> {
  const actor = clampString(params.operatorUsername, 40) || "staff";
  const safeAmt = Math.max(1, Math.round(params.amount));
  const nowIso = new Date().toISOString();

  try {
    await db.transaction(async (tx) => {
      const dueRows = await tx
        .select()
        .from(customerDues)
        .where(eq(customerDues.id, params.customerId))
        .limit(1);

      if (dueRows.length === 0) {
        throw new Error("ক্রেতার বাকি তথ্য পাওয়া যায়নি।");
      }

      const customer = dueRows[0];
      const appliedPayment = Math.min(safeAmt, customer.totalDue);
      const nextDue = Math.max(0, customer.totalDue - appliedPayment);

      await tx
        .update(customerDues)
        .set({
          totalDue: nextDue,
          lastTransactionDate: nowIso,
          updatedBy: actor,
          updatedAt: new Date(),
        })
        .where(eq(customerDues.id, customer.id));

      await tx.insert(dueHistoryItems).values({
        id: uniqueId("dh"),
        dueId: customer.id,
        date: nowIso,
        type: "payment",
        amount: appliedPayment,
        note: `${clampString(params.note, 150) || "বাকি পরিশোধ"} (${actor})`,
      });

      await tx.insert(ledgerEntries).values({
        id: uniqueId("ldg"),
        date: nowIso,
        type: "due_collection",
        title: `বাকি আদায় — ${customer.customerName}`,
        partyOrCategory: customer.customerName,
        amount: appliedPayment,
        realizedCost: Math.round(appliedPayment * 0.65),
        note: `${clampString(params.note, 150) || "আংশিক/পূর্ণ বাকি আদায়"} (${actor})`,
        soldBy: actor,
      });
    });
  } catch (error) {
    console.error("receiveDuePayment failed:", error);
    throw new Error("বাকি জমা সংরক্ষণ করতে সমস্যা হয়েছে।", { cause: error });
  }
}

export async function addExpense(params: {
  title: string;
  category: string;
  amount: number;
  note: string;
  operatorUsername: string;
}): Promise<void> {
  const actor = clampString(params.operatorUsername, 40) || "staff";
  const safeAmt = Math.max(1, Math.round(params.amount));

  try {
    await db.insert(ledgerEntries).values({
      id: uniqueId("ldg"),
      date: new Date().toISOString(),
      type: "expense",
      title: clampString(params.title, 160) || "দোকান খরচ",
      partyOrCategory: clampString(params.category, 100) || "অন্যান্য খরচ",
      amount: safeAmt,
      realizedCost: 0,
      note: params.note.trim() ? clampString(params.note, 200) : null,
      soldBy: actor,
    });
  } catch (error) {
    console.error("addExpense failed:", error);
    throw new Error("খরচ যোগ করতে সমস্যা হয়েছে।", { cause: error });
  }
}

export async function deleteLedgerEntry(entryId: string): Promise<void> {
  try {
    await db.delete(ledgerEntries).where(eq(ledgerEntries.id, entryId));
  } catch (error) {
    console.error("deleteLedgerEntry failed:", error);
    throw new Error("হিসাব এন্ট্রি মুছতে সমস্যা হয়েছে।", { cause: error });
  }
}

export async function updateAiVelocities(
  predictions: Array<{
    id: string;
    estimatedMonthlySales: number;
    demandNote: string;
  }>,
  operatorUsername: string
): Promise<void> {
  if (!Array.isArray(predictions) || predictions.length === 0) return;
  const actor = clampString(operatorUsername, 40) || "staff";

  try {
    const ids = predictions.map((p) => p.id).filter(Boolean);
    if (ids.length === 0) return;

    const existingRows = await db
      .select({ id: products.id, soldThisMonth: products.soldThisMonth })
      .from(products)
      .where(inArray(products.id, ids));
    const soldMap = new Map(
      existingRows.map((r) => [r.id, r.soldThisMonth || 0])
    );

    await db.transaction(async (tx) => {
      for (const pred of predictions) {
        if (!soldMap.has(pred.id)) continue;
        const sold = soldMap.get(pred.id) || 0;
        const est = Math.max(1, Math.round(pred.estimatedMonthlySales), sold);
        await tx
          .update(products)
          .set({
            monthlySalesVelocity: est,
            aiDemandNote: clampString(pred.demandNote, 120),
            updatedBy: actor,
            updatedAt: new Date(),
          })
          .where(eq(products.id, pred.id));
      }
    });
  } catch (error) {
    console.error("updateAiVelocities failed:", error);
    throw new Error("এআই বিক্রয় গতি সংরক্ষণ করা যায়নি।", { cause: error });
  }
}

export async function importShopData(
  data: ShopDataState,
  operatorUsername: string
): Promise<void> {
  const actor = clampString(operatorUsername, 40) || "staff";
  try {
    await db.transaction(async (tx) => {
      for (const cat of data.categories) {
        const cleanCat = clampString(cat, 80);
        if (!cleanCat) continue;
        await tx
          .insert(categories)
          .values({
            id: sanitizeId(cleanCat, "cat"),
            name: cleanCat,
            createdBy: actor,
          })
          .onConflictDoNothing({ target: categories.name });
      }

      for (const p of data.products) {
        const cleanExpiry =
          typeof p.expiryDate === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(p.expiryDate.trim())
            ? p.expiryDate.trim()
            : null;
        await tx
          .insert(products)
          .values({
            id: sanitizeId(p.id || uniqueId("prd"), "prd"),
            category: clampString(p.category, 80) || "General",
            brand: clampString(p.brand, 80) || "Generic",
            name: clampString(p.name, 140) || "Product",
            buyingPrice: clampNumber(p.buyingPrice, 0),
            sellingPrice: clampNumber(p.sellingPrice, 0),
            stock: clampNumber(p.stock, 0),
            reorderThreshold: clampNumber(p.reorderThreshold, 0),
            monthlySalesVelocity: clampNumber(p.monthlySalesVelocity, 0),
            expiryDate: cleanExpiry,
            soldThisMonth: clampNumber(p.soldThisMonth ?? 0, 0),
            aiDemandNote: p.aiDemandNote
              ? clampString(p.aiDemandNote, 120)
              : null,
            lastSoldBy: p.lastSoldBy ? clampString(p.lastSoldBy, 40) : null,
            updatedBy: actor,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: products.id,
            set: {
              category: clampString(p.category, 80) || "General",
              brand: clampString(p.brand, 80) || "Generic",
              name: clampString(p.name, 140) || "Product",
              buyingPrice: clampNumber(p.buyingPrice, 0),
              sellingPrice: clampNumber(p.sellingPrice, 0),
              stock: clampNumber(p.stock, 0),
              reorderThreshold: clampNumber(p.reorderThreshold, 0),
              monthlySalesVelocity: clampNumber(p.monthlySalesVelocity, 0),
              expiryDate: cleanExpiry,
              soldThisMonth: clampNumber(p.soldThisMonth ?? 0, 0),
              aiDemandNote: p.aiDemandNote
                ? clampString(p.aiDemandNote, 120)
                : null,
              lastSoldBy: p.lastSoldBy ? clampString(p.lastSoldBy, 40) : null,
              updatedBy: actor,
              updatedAt: new Date(),
            },
          });
      }

      for (const d of data.customerDues) {
        const dueId = sanitizeId(d.id || uniqueId("due"), "due");
        await tx
          .insert(customerDues)
          .values({
            id: dueId,
            customerName: clampString(d.customerName, 100) || "Customer",
            phone: clampString(d.phone, 30),
            totalDue: clampNumber(d.totalDue, 0),
            lastTransactionDate:
              clampString(d.lastTransactionDate, 40) ||
              new Date().toISOString(),
            updatedBy: actor,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: customerDues.id,
            set: {
              customerName: clampString(d.customerName, 100) || "Customer",
              phone: clampString(d.phone, 30),
              totalDue: clampNumber(d.totalDue, 0),
              lastTransactionDate:
                clampString(d.lastTransactionDate, 40) ||
                new Date().toISOString(),
              updatedBy: actor,
              updatedAt: new Date(),
            },
          });

        for (const h of d.history || []) {
          await tx
            .insert(dueHistoryItems)
            .values({
              id: sanitizeId(h.id || uniqueId("dh"), "dh"),
              dueId,
              date: clampString(h.date, 40) || new Date().toISOString(),
              type: h.type === "payment" ? "payment" : "credit_sale",
              amount: clampNumber(h.amount, 0),
              note: clampString(h.note, 200),
            })
            .onConflictDoNothing({ target: dueHistoryItems.id });
        }
      }

      for (const l of data.ledgerEntries) {
        await tx
          .insert(ledgerEntries)
          .values({
            id: sanitizeId(l.id || uniqueId("ldg"), "ldg"),
            date: clampString(l.date, 40) || new Date().toISOString(),
            type:
              l.type === "due_collection"
                ? "due_collection"
                : l.type === "expense"
                ? "expense"
                : "cash_sale",
            title: clampString(l.title, 160) || "Entry",
            partyOrCategory: clampString(l.partyOrCategory, 100) || "General",
            amount: clampNumber(l.amount, 0),
            realizedCost: clampNumber(l.realizedCost, 0),
            note: l.note ? clampString(l.note, 200) : null,
            soldBy: clampString(l.soldBy || actor, 40) || actor,
            productId: l.productId ? clampString(l.productId, 128) : null,
            productName: l.productName
              ? clampString(l.productName, 140)
              : null,
            quantity:
              typeof l.quantity === "number"
                ? clampNumber(l.quantity, 0)
                : null,
          })
          .onConflictDoNothing({ target: ledgerEntries.id });
      }
    });
  } catch (error) {
    console.error("importShopData failed:", error);
    throw new Error("ব্যাকআপ ইমপোর্ট করতে সমস্যা হয়েছে।", { cause: error });
  }
}

export async function insertRandomMockData(operatorUsername: string): Promise<{
  productsCount: number;
  duesCount: number;
  ledgerCount: number;
}> {
  const mockData = generateRandomMockShopData(operatorUsername);
  await importShopData(mockData, operatorUsername);
  return {
    productsCount: mockData.products.length,
    duesCount: mockData.customerDues.length,
    ledgerCount: mockData.ledgerEntries.length,
  };
}

export async function resetAllShopData(): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await tx.delete(dueHistoryItems);
      await tx.delete(customerDues);
      await tx.delete(ledgerEntries);
      await tx.delete(products);
      await tx.delete(categories);
      for (const catName of DEFAULT_CATEGORIES) {
        await tx
          .insert(categories)
          .values({
            id: sanitizeId(catName, "cat"),
            name: catName,
            createdBy: "system",
          })
          .onConflictDoNothing({ target: categories.name });
      }
      await tx
        .insert(shopMeta)
        .values({
          key: "seeded_default_categories",
          value: "true",
        })
        .onConflictDoUpdate({
          target: shopMeta.key,
          set: { value: "true", updatedAt: new Date() },
        });
    });
  } catch (error) {
    console.error("resetAllShopData failed:", error);
    throw new Error("ডাটা রিসেট করতে সমস্যা হয়েছে।", { cause: error });
  }
}
