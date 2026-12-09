import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { AuthRequest, requireAuth } from "./src/middleware/auth.ts";
import {
  addAllowedEmail,
  addCategory,
  addExpense,
  adjustStock,
  createStaffUser,
  deleteLedgerEntry,
  deleteProduct,
  deleteStaffUser,
  fetchFullShopSnapshot,
  getAdminSetupStatus,
  importShopData,
  insertRandomMockData,
  receiveDuePayment,
  recordSale,
  removeAllowedEmail,
  resetAllShopData,
  resetStaffPassword,
  saveProduct,
  toggleStaffActive,
  updateAiVelocities,
  verifyOperatorCredentials,
} from "./src/db/shopRepo.ts";
import { Product, ShopDataState, StaffRole } from "./src/types.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT =
  process.env.RENDER === "true" && process.env.PORT
    ? Number(process.env.PORT)
    : 3000;

async function startServer() {
  const app = express();
  const allowedOrigins = (process.env.APP_ORIGIN || "")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);
  app.use((req, res, next) => {
    const origin = (req.headers.origin || "").replace(/\/$/, "");
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", req.headers.origin as string);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "chittabilash-api" });
  });

  // Workspace & Operator Auth endpoints (Firebase ID token verified via requireAuth)
  app.get("/api/shop/workspace", requireAuth, async (req: AuthRequest, res) => {
    try {
      const status = await getAdminSetupStatus("champak");
      res.json({
        authorized: true,
        isFirebaseAdmin: Boolean(req.isShopAdmin),
        email: req.userEmail || "",
        adminStatus: status,
      });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "ওয়ার্কস্পেস তথ্য লোড করা যায়নি।",
      });
    }
  });

  app.post("/api/auth/verify-operator", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { username, password } = req.body as {
        username?: string;
        password?: string;
      };
      if (typeof username !== "string" || typeof password !== "string" || !password) {
        res.status(400).json({ ok: false, error: "ইউজার আইডি ও পাসওয়ার্ড দিন।" });
        return;
      }
      const result = await verifyOperatorCredentials(username, password);
      if (!result.ok) {
        res.status(401).json(result);
        return;
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({
        ok: false,
        error:
          error instanceof Error ? error.message : "লগইন যাচাই করা যায়নি।",
      });
    }
  });

  app.post("/api/auth/setup-first-admin", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.isShopAdmin) {
        res.status(403).json({
          error: "শুধুমাত্র দোকানের মালিক প্রথম অ্যাডমিন অ্যাকাউন্ট তৈরি করতে পারবেন।",
        });
        return;
      }
      const status = await getAdminSetupStatus("champak");
      if (status.hasStoredAdminCred || status.hasEnvAdmin) {
        res.status(409).json({ error: "অ্যাডমিন অ্যাকাউন্ট আগে থেকেই সেটআপ করা আছে।" });
        return;
      }
      const { password } = req.body as { password?: string };
      if (typeof password !== "string" || password.length < 4) {
        res.status(400).json({ error: "অ্যাডমিন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।" });
        return;
      }
      const profile = await createStaffUser({
        username: status.adminId,
        displayName: status.adminId,
        password,
        role: "admin",
        adminUsername: status.adminId,
      });
      res.json({ profile });
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error ? error.message : "অ্যাডমিন সেটআপ করা যায়নি।",
      });
    }
  });

  // Shop snapshot & CRUD APIs backed by PostgreSQL (Cloud SQL + Drizzle)
  app.get("/api/shop/data", requireAuth, async (req: AuthRequest, res) => {
    try {
      const snapshot = await fetchFullShopSnapshot(
        Boolean(req.isShopAdmin),
        req.userEmail || "system"
      );
      res.json(snapshot);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "দোকানের তথ্য লোড করতে সমস্যা হয়েছে।",
      });
    }
  });

  app.post("/api/shop/categories", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { name, operatorUsername } = req.body as {
        name?: string;
        operatorUsername?: string;
      };
      if (!name || !name.trim()) {
        res.status(400).json({ error: "ক্যাটাগরির নাম দিন।" });
        return;
      }
      await addCategory(name, operatorUsername || req.userEmail || "staff");
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "ক্যাটাগরি যোগ করতে সমস্যা হয়েছে।",
      });
    }
  });

  app.post("/api/shop/products", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { productData, existingId, operatorUsername } = req.body as {
        productData?: Omit<Product, "id" | "updatedAt">;
        existingId?: string;
        operatorUsername?: string;
      };
      if (!productData || !productData.name || !productData.brand) {
        res.status(400).json({ error: "পণ্যের নাম ও ব্র্যান্ড দিন।" });
        return;
      }
      await saveProduct(
        productData,
        operatorUsername || req.userEmail || "staff",
        existingId
      );
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "পণ্য সংরক্ষণ করতে সমস্যা হয়েছে।",
      });
    }
  });

  app.patch("/api/shop/products/:id/stock", requireAuth, async (req: AuthRequest, res) => {
    try {
      const productId = String(req.params.id || "");
      const { delta, operatorUsername } = req.body as {
        delta?: number;
        operatorUsername?: string;
      };
      if (!productId || typeof delta !== "number" || !Number.isFinite(delta)) {
        res.status(400).json({ error: "সঠিক স্টক পরিবর্তনের পরিমাণ দিন।" });
        return;
      }
      await adjustStock(productId, delta, operatorUsername || req.userEmail || "staff");
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "স্টক আপডেট করতে সমস্যা হয়েছে।",
      });
    }
  });

  app.delete("/api/shop/products/:id", requireAuth, async (req: AuthRequest, res) => {
    try {
      const productId = String(req.params.id || "");
      if (!productId) {
        res.status(400).json({ error: "পণ্য আইডি প্রয়োজন।" });
        return;
      }
      await deleteProduct(productId);
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error ? error.message : "পণ্য মুছতে সমস্যা হয়েছে।",
      });
    }
  });

  app.post("/api/shop/sales", requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        productId?: string;
        quantity?: number;
        unitPrice?: number;
        paymentMode?: "cash" | "credit";
        customerName?: string;
        phone?: string;
        paidNow?: number;
        operatorUsername?: string;
      };
      if (!body.productId || !body.quantity || body.quantity <= 0) {
        res.status(400).json({ error: "বিক্রির সঠিক তথ্য দিন।" });
        return;
      }
      const result = await recordSale({
        productId: body.productId,
        quantity: body.quantity,
        unitPrice: Number(body.unitPrice) || 0,
        paymentMode: body.paymentMode === "credit" ? "credit" : "cash",
        customerName: body.customerName || "",
        phone: body.phone || "",
        paidNow: Number(body.paidNow) || 0,
        operatorUsername: body.operatorUsername || req.userEmail || "staff",
      });
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "বিক্রি নথিভুক্ত করতে সমস্যা হয়েছে।",
      });
    }
  });

  app.post("/api/shop/dues/:id/payment", requireAuth, async (req: AuthRequest, res) => {
    try {
      const customerId = String(req.params.id || "");
      const { amount, note, operatorUsername } = req.body as {
        amount?: number;
        note?: string;
        operatorUsername?: string;
      };
      if (!customerId || !amount || amount <= 0) {
        res.status(400).json({ error: "সঠিক জমার পরিমাণ দিন।" });
        return;
      }
      await receiveDuePayment({
        customerId,
        amount,
        note: note || "",
        operatorUsername: operatorUsername || req.userEmail || "staff",
      });
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "বাকি জমা সংরক্ষণ করতে সমস্যা হয়েছে।",
      });
    }
  });

  app.post("/api/shop/expenses", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { title, category, amount, note, operatorUsername } = req.body as {
        title?: string;
        category?: string;
        amount?: number;
        note?: string;
        operatorUsername?: string;
      };
      if (!title || !amount || amount <= 0) {
        res.status(400).json({ error: "খরচের বিবরণ ও পরিমাণ দিন।" });
        return;
      }
      await addExpense({
        title,
        category: category || "অন্যান্য খরচ",
        amount,
        note: note || "",
        operatorUsername: operatorUsername || req.userEmail || "staff",
      });
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error ? error.message : "খরচ যোগ করতে সমস্যা হয়েছে।",
      });
    }
  });

  app.delete("/api/shop/ledger/:id", requireAuth, async (req: AuthRequest, res) => {
    try {
      const entryId = String(req.params.id || "");
      if (!entryId) {
        res.status(400).json({ error: "এন্ট্রি আইডি প্রয়োজন।" });
        return;
      }
      await deleteLedgerEntry(entryId);
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "হিসাব এন্ট্রি মুছতে সমস্যা হয়েছে।",
      });
    }
  });

  app.post("/api/shop/ai-velocities", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { predictions, operatorUsername } = req.body as {
        predictions?: Array<{
          id: string;
          estimatedMonthlySales: number;
          demandNote: string;
        }>;
        operatorUsername?: string;
      };
      await updateAiVelocities(
        Array.isArray(predictions) ? predictions : [],
        operatorUsername || req.userEmail || "staff"
      );
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "এআই বিশ্লেষণ সংরক্ষণ করা যায়নি।",
      });
    }
  });

  app.post("/api/shop/import", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { data, operatorUsername } = req.body as {
        data?: ShopDataState;
        operatorUsername?: string;
      };
      if (!data || !Array.isArray(data.products)) {
        res.status(400).json({ error: "সঠিক ব্যাকআপ ডেটা দিন।" });
        return;
      }
      await importShopData(data, operatorUsername || req.userEmail || "staff");
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "ব্যাকআপ ইমপোর্ট করতে সমস্যা হয়েছে।",
      });
    }
  });

  // Admin-only routes
  app.post("/api/shop/staff", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.isShopAdmin) {
        res.status(403).json({ error: "শুধুমাত্র অ্যাডমিন নতুন ইউজার তৈরি করতে পারবেন।" });
        return;
      }
      const { username, displayName, password, role, adminUsername } = req.body as {
        username?: string;
        displayName?: string;
        password?: string;
        role?: StaffRole;
        adminUsername?: string;
      };
      const profile = await createStaffUser({
        username: username || "",
        displayName: displayName || username || "",
        password: password || "",
        role: role === "admin" ? "admin" : "staff",
        adminUsername: adminUsername || "admin",
      });
      res.json({ profile });
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error ? error.message : "নতুন ইউজার তৈরি করা যায়নি।",
      });
    }
  });

  app.post("/api/shop/staff/:username/reset-password", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.isShopAdmin) {
        res.status(403).json({ error: "শুধুমাত্র অ্যাডমিন পাসওয়ার্ড পরিবর্তন করতে পারবেন।" });
        return;
      }
      const username = String(req.params.username || "");
      const { newPassword } = req.body as { newPassword?: string };
      await resetStaffPassword({ username, newPassword: newPassword || "" });
      res.json({ ok: true });
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : "পাসওয়ার্ড পরিবর্তন করা যায়নি।",
      });
    }
  });

  app.patch("/api/shop/staff/:username/active", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.isShopAdmin) {
        res.status(403).json({ error: "শুধুমাত্র অ্যাডমিন স্ট্যাটাস পরিবর্তন করতে পারবেন।" });
        return;
      }
      const username = String(req.params.username || "");
      const { isActive } = req.body as { isActive?: boolean };
      await toggleStaffActive(username, Boolean(isActive));
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error ? error.message : "স্ট্যাটাস পরিবর্তন করা যায়নি।",
      });
    }
  });

  app.delete("/api/shop/staff/:username", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.isShopAdmin) {
        res.status(403).json({ error: "শুধুমাত্র অ্যাডমিন ইউজার মুছতে পারবেন।" });
        return;
      }
      const username = String(req.params.username || "");
      await deleteStaffUser(username);
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error ? error.message : "ইউজার মুছে ফেলা যায়নি।",
      });
    }
  });

  app.post("/api/shop/allowed-emails", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.isShopAdmin) {
        res.status(403).json({ error: "শুধুমাত্র অ্যাডমিন ইমেইল যোগ করতে পারবেন।" });
        return;
      }
      const { email, addedBy } = req.body as { email?: string; addedBy?: string };
      await addAllowedEmail(email || "", addedBy || "admin");
      res.json({ ok: true });
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error ? error.message : "ইমেইল যোগ করা যায়নি।",
      });
    }
  });

  app.delete("/api/shop/allowed-emails/:email", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.isShopAdmin) {
        res.status(403).json({ error: "শুধুমাত্র অ্যাডমিন ইমেইল সরাতে পারবেন।" });
        return;
      }
      const email = decodeURIComponent(String(req.params.email || ""));
      await removeAllowedEmail(email);
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error ? error.message : "ইমেইল সরানো যায়নি।",
      });
    }
  });

  app.post("/api/shop/admin/mock", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.isShopAdmin) {
        res.status(403).json({ error: "শুধুমাত্র অ্যাডমিন মক ডাটা যোগ করতে পারবেন।" });
        return;
      }
      const { operatorUsername } = req.body as { operatorUsername?: string };
      const summary = await insertRandomMockData(
        operatorUsername || req.userEmail || "admin"
      );
      res.json(summary);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "মক টেস্ট ডাটা যোগ করতে সমস্যা হয়েছে।",
      });
    }
  });

  app.post("/api/shop/admin/reset", requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.isShopAdmin) {
        res.status(403).json({ error: "শুধুমাত্র অ্যাডমিন ডাটা রিসেট করতে পারবেন।" });
        return;
      }
      await resetAllShopData();
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error ? error.message : "ডাটা রিসেট করতে সমস্যা হয়েছে।",
      });
    }
  });

  // Gemini AI integration
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  async function generateJsonWithFallback(params: {
    contents: unknown;
    schema: Record<string, unknown>;
  }) {
    const attempts: Array<{ model: string; thinkingLevel: ThinkingLevel }> = [
      { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL },
      { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL },
      { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW },
    ];

    let lastError: unknown;
    for (let i = 0; i < attempts.length; i++) {
      const { model, thinkingLevel } = attempts[i];
      try {
        const response = await ai.models.generateContent({
          model,
          contents: params.contents as Parameters<
            typeof ai.models.generateContent
          >[0]["contents"],
          config: {
            thinkingConfig: { thinkingLevel },
            responseMimeType: "application/json",
            responseSchema: params.schema,
          },
        });
        const raw = (response.text ?? "")
          .trim()
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/```\s*$/i, "")
          .trim();
        return JSON.parse(raw || "{}");
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isAuthOrKeyError =
          msg.includes("API_KEY_INVALID") ||
          msg.includes("PERMISSION_DENIED") ||
          msg.includes("403");
        if (isAuthOrKeyError) {
          throw err;
        }
        if (i === 0) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
    }
    throw lastError;
  }

  app.post("/api/scan-product", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { imageBase64, mimeType, categories } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        categories?: string[];
      };

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            "সার্ভারে GEMINI_API_KEY সেট করা নেই। অনুগ্রহ করে Settings > Secrets প্যানেল থেকে API কী কনফিগার করুন।",
        });
        return;
      }

      if (!imageBase64 || !mimeType) {
        res.status(400).json({
          error:
            "সঠিক ছবি পাওয়া যায়নি। অনুগ্রহ করে আবার ছবি তুলুন বা আপলোড করুন।",
        });
        return;
      }

      const categoryList =
        Array.isArray(categories) && categories.length > 0
          ? categories
          : [
              "Bangles & Kada",
              "Creams & Facewash",
              "Earrings & Jhumka",
              "Eyeliners & Kajal",
              "Lipsticks",
              "Notebooks & Diaries",
              "Office & Art Stationery",
              "Pens & Pencils",
              "Perfumes & Deodorants",
            ];

      const cleanBase64 = imageBase64.includes(",")
        ? imageBase64.split(",")[1]
        : imageBase64;

      const promptText = `Identify the retail product in this photo for Indian shop "চিত্তবিলাস" (cosmetics, jewelry, perfumes, stationery). Read vertical/curved packaging text carefully.
Return JSON:
- category: best match from ${JSON.stringify(categoryList)} (or short English category).
- brand: English brand name (e.g. "Fogg", "Lakmé", "Boroline", "Classmate").
- productName: clear English product name with variant/size (e.g. "Marco Body Spray (150 ml)").
- estimatedSellingPrice: Indian MRP integer in INR.
- estimatedBuyingPrice: wholesale cost integer in INR (65-82% of MRP, < sellingPrice).
- estimatedMonthlySales: realistic monthly units sold integer.`;

      const parsed = (await generateJsonWithFallback({
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              },
            },
            { text: promptText },
          ],
        },
        schema: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING },
            brand: { type: Type.STRING },
            productName: { type: Type.STRING },
            estimatedSellingPrice: { type: Type.NUMBER },
            estimatedBuyingPrice: { type: Type.NUMBER },
            estimatedMonthlySales: { type: Type.NUMBER },
          },
          required: [
            "category",
            "brand",
            "productName",
            "estimatedSellingPrice",
            "estimatedBuyingPrice",
            "estimatedMonthlySales",
          ],
        },
      })) as Record<string, unknown>;

      const selling = Math.max(
        0,
        Math.round(Number(parsed.estimatedSellingPrice) || 0)
      );
      let buying = Math.max(
        0,
        Math.round(Number(parsed.estimatedBuyingPrice) || 0)
      );
      if (selling > 1 && (buying <= 0 || buying >= selling)) {
        buying = Math.max(1, Math.round(selling * 0.75));
      }

      res.json({
        category: String(parsed.category || categoryList[0]),
        brand: String(parsed.brand || ""),
        productName: String(parsed.productName || ""),
        estimatedSellingPrice: selling,
        estimatedBuyingPrice: buying,
        estimatedMonthlySales: Math.max(
          1,
          Math.round(Number(parsed.estimatedMonthlySales) || 12)
        ),
      });
    } catch (error: unknown) {
      console.error("Gemini vision scan error:", error);
      const message = error instanceof Error ? error.message : "Unknown error";
      if (
        message.includes("API_KEY_INVALID") ||
        message.includes("PERMISSION_DENIED") ||
        message.includes("403")
      ) {
        res.status(403).json({
          error:
            "API কী সঠিক নয় বা অনুমতি নেই। অনুগ্রহ করে Settings > Secrets প্যানেল পরীক্ষা করুন।",
        });
        return;
      }
      if (
        message.includes("503") ||
        message.includes("UNAVAILABLE") ||
        message.includes("429") ||
        message.includes("RESOURCE_EXHAUSTED")
      ) {
        res.status(503).json({
          error:
            "এআই সার্ভারে সাময়িকভাবে অতিরিক্ত চাপ রয়েছে। অনুগ্রহ করে 'আবার চেষ্টা করুন' বোতামে চাপ দিন।",
        });
        return;
      }
      res.status(500).json({
        error:
          "ছবি বিশ্লেষণ করতে সমস্যা হয়েছে। অনুগ্রহ করে 'আবার চেষ্টা করুন' অথবা পরিষ্কার ছবি দিন।",
        details: message,
      });
    }
  });

  app.post(
    "/api/analyze-sales-velocity",
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const { products } = req.body as {
          products?: Array<{
            id: string;
            category: string;
            brand: string;
            name: string;
            buyingPrice: number;
            sellingPrice: number;
            stock: number;
            soldThisMonth?: number;
          }>;
        };

        if (!process.env.GEMINI_API_KEY) {
          res.status(500).json({
            error:
              "সার্ভারে GEMINI_API_KEY সেট করা নেই। অনুগ্রহ করে Settings > Secrets প্যানেল থেকে API কী কনফিগার করুন।",
          });
          return;
        }

        if (!Array.isArray(products) || products.length === 0) {
          res
            .status(400)
            .json({ error: "বিশ্লেষণের জন্য কোনো পণ্য পাওয়া যায়নি।" });
          return;
        }

        const compactList = products.map((p) => ({
          id: p.id,
          category: p.category,
          brand: p.brand,
          name: p.name,
          sellingPrice: p.sellingPrice,
          stock: p.stock,
          recordedSold: p.soldThisMonth || 0,
        }));

        const prompt = `You are a retail demand forecasting AI for an Indian cosmetic, imitation jewelry, perfume & stationery shop named "চিত্তবিলাস".
For each product below, automatically estimate realistic monthly unit sales ("estimatedMonthlySales") based on Indian neighborhood retail demand, price point (cheaper everyday items like ₹10 creams, pens, kajal sell more units; expensive jewelry/perfumes sell fewer), brand popularity, and any "recordedSold" units already logged. Also give a concise 2-4 word Bengali demand insight ("demandNote", e.g., "দৈনন্দিন দ্রুত চাহিদা", "উৎসব ও উপহারে জনপ্রিয়", "নিয়মিত স্কুল-অফিস চাহিদা").

Products:
${JSON.stringify(compactList)}`;

        const parsed = await generateJsonWithFallback({
          contents: prompt,
          schema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                estimatedMonthlySales: { type: Type.NUMBER },
                demandNote: { type: Type.STRING },
              },
              required: ["id", "estimatedMonthlySales", "demandNote"],
            },
          },
        });
        res.json({ predictions: Array.isArray(parsed) ? parsed : [] });
      } catch (error: unknown) {
        console.error("AI velocity analysis error:", error);
        res.status(500).json({
          error: "এআই বিক্রয় গতি বিশ্লেষণ করতে সমস্যা হয়েছে।",
        });
      }
    }
  );

  function extractFirstJsonObject(
    rawText: string
  ): Record<string, unknown> | null {
    const cleaned = rawText
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();

    const tryParse = (candidate: string): Record<string, unknown> | null => {
      try {
        const val = JSON.parse(candidate);
        if (val && typeof val === "object" && !Array.isArray(val)) {
          return val as Record<string, unknown>;
        }
      } catch {
        // ignore
      }
      return null;
    };

    const direct = tryParse(cleaned);
    if (direct) return direct;

    const start = cleaned.indexOf("{");
    if (start === -1) return null;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          const slice = cleaned.slice(start, i + 1);
          const parsedSlice = tryParse(slice);
          if (parsedSlice) return parsedSlice;
          break;
        }
      }
    }

    const regexMatch = cleaned.match(/\{[\s\S]*\}/);
    return regexMatch ? tryParse(regexMatch[0]) : null;
  }

  async function generateGroundedSearchWithFallback(prompt: string) {
    const attempts: Array<{
      model: string;
      thinkingLevel?: ThinkingLevel;
      delayMs: number;
    }> = [
      {
        model: "gemini-3.1-flash-lite",
        thinkingLevel: ThinkingLevel.MINIMAL,
        delayMs: 350,
      },
      { model: "gemini-4-hydrogen", delayMs: 0 },
    ];

    let lastError: unknown;
    for (let i = 0; i < attempts.length; i++) {
      const { model, thinkingLevel, delayMs } = attempts[i];
      try {
        const config: Record<string, unknown> = {
          tools: [{ googleSearch: {} }],
        };
        if (thinkingLevel) {
          config.thinkingConfig = { thinkingLevel };
        }
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: config as Parameters<
            typeof ai.models.generateContent
          >[0]["config"],
        });
        return response;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes("429") && !msg.includes("RESOURCE_EXHAUSTED")) {
          console.log(
            `Market price search attempt ${i + 1} (${model}) fallback triggered`
          );
        }
        const isAuthOrKeyError =
          msg.includes("API_KEY_INVALID") ||
          msg.includes("PERMISSION_DENIED") ||
          msg.includes("403");
        if (isAuthOrKeyError) {
          throw err;
        }
        if (delayMs > 0) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
      }
    }
    throw lastError;
  }

  app.post(
    "/api/market-price-lookup",
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const { productName, brand, category } = req.body as {
          productName?: string;
          brand?: string;
          category?: string;
        };

        if (!process.env.GEMINI_API_KEY) {
          res.status(500).json({
            error:
              "সার্ভারে GEMINI_API_KEY সেট করা নেই। অনুগ্রহ করে Settings > Secrets প্যানেল থেকে API কী কনফিগার করুন।",
          });
          return;
        }

        const cleanName = (productName || "").trim();
        const cleanBrand = (brand || "").trim();
        const cleanCategory = (category || "").trim();
        const queryText = [cleanBrand, cleanName].filter(Boolean).join(" ").trim();

        if (queryText.length < 2) {
          res.status(400).json({
            error:
              "অনলাইন দাম খুঁজতে অনুগ্রহ করে অন্তত পণ্যের নাম বা ব্র্যান্ড লিখুন।",
          });
          return;
        }

        const marketSchema = {
          type: Type.OBJECT,
          properties: {
            platforms: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  platform: { type: Type.STRING },
                  priceRange: { type: Type.STRING },
                  minPrice: { type: Type.NUMBER, nullable: true },
                  maxPrice: { type: Type.NUMBER, nullable: true },
                  note: { type: Type.STRING },
                },
                required: ["platform", "priceRange", "note"],
              },
            },
            suggestedSellingPrice: { type: Type.NUMBER, nullable: true },
            summaryBn: { type: Type.STRING },
          },
          required: ["platforms", "summaryBn"],
        };

        const prompt = `Search Indian e-commerce marketplaces (Flipkart, Amazon India, and Meesho) for the current selling price in INR (₹) of this retail product:
Product: "${queryText}"
Category: "${cleanCategory || "Cosmetics / Jewelry / Perfume / Stationery"}"

Find real current Indian retail listings/prices on Flipkart, Amazon.in, and Meesho.
Respond ONLY with a single raw JSON object (no markdown fences, no extra prose) using this exact structure:
{
  "platforms": [
    {
      "platform": "Flipkart",
      "priceRange": "₹320 - ₹399" or "তথ্য পাওয়া যায়নি",
      "minPrice": 320 or null,
      "maxPrice": 399 or null,
      "note": "সংক্ষিপ্ত বাংলা তথ্য (যেমন প্যাক/ভ্যারিয়েন্ট বা ছাড়)"
    },
    {
      "platform": "Amazon",
      "priceRange": "₹...",
      "minPrice": 0 or null,
      "maxPrice": 0 or null,
      "note": "সংক্ষিপ্ত বাংলা তথ্য"
    },
    {
      "platform": "Meesho",
      "priceRange": "₹...",
      "minPrice": 0 or null,
      "maxPrice": 0 or null,
      "note": "সংক্ষিপ্ত বাংলা তথ্য"
    }
  ],
  "suggestedSellingPrice": integer INR recommended competitive shop price or null,
  "summaryBn": "১-২ লাইনের সহজ বাংলায় অনলাইন বাজারদরের সারাংশ"
}`;

        type ParsedMarketPayload = {
          platforms?: Array<{
            platform?: string;
            priceRange?: string;
            minPrice?: number | null;
            maxPrice?: number | null;
            note?: string;
          }>;
          suggestedSellingPrice?: number | null;
          summaryBn?: string;
        };

        let parsed: ParsedMarketPayload | null = null;
        let rawChunks: Array<{ web?: { uri?: string; title?: string } }> = [];
        let isLiveSearch = false;

        try {
          const response = await generateGroundedSearchWithFallback(prompt);
          const rawText = (response.text ?? "").trim();
          rawChunks =
            (response.candidates?.[0]?.groundingMetadata
              ?.groundingChunks as typeof rawChunks) ?? [];
          isLiveSearch = true;

          parsed = extractFirstJsonObject(
            rawText
          ) as ParsedMarketPayload | null;

          if (!parsed && rawText.length > 0) {
            parsed = (await generateJsonWithFallback({
              contents: `Extract ONLY the Flipkart, Amazon, and Meesho INR prices already found in the search text below into the requested JSON structure. Do not invent prices that are not in the text; use null and "তথ্য পাওয়া যায়নি" if missing.\n\nSearch text:\n${rawText}`,
              schema: marketSchema,
            })) as ParsedMarketPayload;
          }
        } catch (searchErr) {
          const searchMsg =
            searchErr instanceof Error ? searchErr.message : String(searchErr);
          const isAuthOrKeyError =
            searchMsg.includes("API_KEY_INVALID") ||
            searchMsg.includes("PERMISSION_DENIED") ||
            searchMsg.includes("403");
          if (isAuthOrKeyError) {
            throw searchErr;
          }

          const estimatePrompt = `You are an Indian retail & e-commerce pricing analyst for shop "চিত্তবিলাস".
Estimate typical current Indian selling price ranges in INR (₹) on Flipkart, Amazon India, and Meesho for this retail product based on standard Indian MRP and typical e-commerce discounts:
Product: "${queryText}"
Category: "${cleanCategory || "Cosmetics / Jewelry / Perfume / Stationery"}"

Provide realistic Indian market price ranges for each of Flipkart, Amazon, and Meesho, a competitive local shop "suggestedSellingPrice" in integer INR, and a concise 1-2 sentence Bengali summary in "summaryBn" noting these are AI-estimated market prices.`;

          parsed = (await generateJsonWithFallback({
            contents: estimatePrompt,
            schema: marketSchema,
          })) as ParsedMarketPayload;
          isLiveSearch = false;
        }

        if (!parsed) {
          throw new Error("EMPTY_OR_UNPARSEABLE_SEARCH_RESPONSE");
        }

        const sources: Array<{ title: string; uri: string }> = [];
        const seenUris = new Set<string>();
        for (const chunk of rawChunks) {
          const uri = chunk?.web?.uri;
          const title = chunk?.web?.title;
          if (
            typeof uri === "string" &&
            (uri.startsWith("https://") || uri.startsWith("http://")) &&
            !seenUris.has(uri)
          ) {
            seenUris.add(uri);
            sources.push({
              title:
                typeof title === "string" && title.trim() ? title.trim() : uri,
              uri,
            });
          }
          if (sources.length >= 6) break;
        }

        const encodedQuery = encodeURIComponent(queryText);
        const fallbackSearchUrls: Record<
          "Flipkart" | "Amazon" | "Meesho",
          string
        > = {
          Flipkart: `https://www.flipkart.com/search?q=${encodedQuery}`,
          Amazon: `https://www.amazon.in/s?k=${encodedQuery}`,
          Meesho: `https://www.meesho.com/search?q=${encodedQuery}`,
        };

        const targetPlatforms = ["Flipkart", "Amazon", "Meesho"] as const;
        const incomingPlatforms = Array.isArray(parsed.platforms)
          ? parsed.platforms
          : [];

        const platforms = targetPlatforms.map((platformName) => {
          const matched = incomingPlatforms.find(
            (p) =>
              typeof p?.platform === "string" &&
              p.platform.toLowerCase().includes(platformName.toLowerCase())
          );
          const matchedUrl =
            sources.find(
              (s) =>
                s.uri.toLowerCase().includes(platformName.toLowerCase()) ||
                s.title.toLowerCase().includes(platformName.toLowerCase())
            )?.uri || fallbackSearchUrls[platformName];

          const minP =
            typeof matched?.minPrice === "number" &&
            Number.isFinite(matched.minPrice) &&
            matched.minPrice > 0
              ? Math.round(matched.minPrice)
              : null;
          const maxP =
            typeof matched?.maxPrice === "number" &&
            Number.isFinite(matched.maxPrice) &&
            matched.maxPrice > 0
              ? Math.round(matched.maxPrice)
              : null;

          return {
            platform: platformName,
            priceRange:
              typeof matched?.priceRange === "string" &&
              matched.priceRange.trim()
                ? matched.priceRange.trim()
                : minP
                ? maxP && maxP > minP
                  ? `₹${minP} - ₹${maxP}`
                  : `₹${minP}`
                : "তথ্য পাওয়া যায়নি",
            minPrice: minP,
            maxPrice: maxP,
            note:
              typeof matched?.note === "string" && matched.note.trim()
                ? matched.note.trim()
                : "",
            url: matchedUrl,
          };
        });

        const suggestedSellingPrice =
          typeof parsed.suggestedSellingPrice === "number" &&
          Number.isFinite(parsed.suggestedSellingPrice) &&
          parsed.suggestedSellingPrice > 0
            ? Math.round(parsed.suggestedSellingPrice)
            : null;

        res.json({
          query: queryText,
          isLiveSearch,
          platforms,
          suggestedSellingPrice,
          summaryBn:
            typeof parsed.summaryBn === "string" && parsed.summaryBn.trim()
              ? parsed.summaryBn.trim()
              : "",
          sources,
        });
      } catch (error: unknown) {
        console.error("Market price lookup error:", error);
        const message =
          error instanceof Error ? error.message : "Unknown error";
        if (
          message.includes("API_KEY_INVALID") ||
          message.includes("PERMISSION_DENIED") ||
          message.includes("403")
        ) {
          res.status(403).json({
            error:
              "API কী সঠিক নয় বা অনুমতি নেই। অনুগ্রহ করে Settings > Secrets প্যানেল পরীক্ষা করুন।",
          });
          return;
        }
        if (
          message.includes("429") ||
          message.includes("RESOURCE_EXHAUSTED")
        ) {
          res.status(429).json({
            error:
              "এআই কোটা সাময়িকভাবে পূর্ণ হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।",
          });
          return;
        }
        if (message.includes("503") || message.includes("UNAVAILABLE")) {
          res.status(503).json({
            error:
              "এআই সার্ভারে সাময়িকভাবে চাপ রয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।",
          });
          return;
        }
        res.status(500).json({
          error:
            "অনলাইন দাম খুঁজতে সমস্যা হয়েছে। পণ্যের নাম আরেকটু স্পষ্ট লিখে আবার চেষ্টা করুন।",
        });
      }
    }
  );

  // Never let /api/* fall through to Vite SPA HTML or Express HTML error pages
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API রুট পাওয়া যায়নি।" });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith("/api")) {
        console.error("Unhandled API middleware error:", err);
        const status =
          typeof (err as { status?: unknown })?.status === "number"
            ? (err as { status: number }).status
            : 500;
        res.status(status).json({
          error:
            status === 413
              ? "ছবির ফাইল আকার খুব বড় হয়েছে। অনুগ্রহ করে ছোট ছবি ব্যবহার করুন।"
              : "সার্ভার অনুরোধটি প্রসেস করতে পারেনি। আবার চেষ্টা করুন।",
        });
        return;
      }
      next(err);
    }
  );

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });

    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript").send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== "undefined") {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document
      .querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]')
      .forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
