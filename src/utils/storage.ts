import { INITIAL_SHOP_DATA } from "../data/seedData";
import { ShopDataState } from "../types";

const STORAGE_KEY = "roop_o_lekhoni_shop_v1";

const LEGACY_CATEGORY_MAP: Record<string, string> = {
  "লিপস্টিকস": "Lipsticks",
  "আইলাইনার ও কাজল": "Eyeliners & Kajal",
  "পারফিউম ও ডিও": "Perfumes & Deodorants",
  "কানের দুল": "Earrings & Jhumka",
  "চুড়ি ও বালা": "Bangles & Kada",
  "ক্রিম ও ফেসওয়াশ": "Creams & Facewash",
  "খাতা ও ডায়েরি": "Notebooks & Diaries",
  "কলম ও পেন্সিল": "Pens & Pencils",
  "অফিস ও আর্ট স্টেশনারি": "Office & Art Stationery",
};

const SEED_PRODUCT_BY_ID = new Map(
  INITIAL_SHOP_DATA.products.map((p) => [p.id, p])
);

const HAS_BENGALI_REGEX = /[\u0980-\u09FF]/;

export function loadShopData(): ShopDataState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_SHOP_DATA));
      return INITIAL_SHOP_DATA;
    }
    const parsed = JSON.parse(raw) as Partial<ShopDataState>;

    const rawCategories =
      Array.isArray(parsed.categories) && parsed.categories.length > 0
        ? parsed.categories
        : [...INITIAL_SHOP_DATA.categories];

    const migratedCategories = Array.from(
      new Set(
        rawCategories.map((c) => LEGACY_CATEGORY_MAP[c] || c)
      )
    ).sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));

    const rawProducts = Array.isArray(parsed.products)
      ? parsed.products
      : INITIAL_SHOP_DATA.products;

    const migratedProducts = rawProducts
      .map((p) => {
        const mappedCat = LEGACY_CATEGORY_MAP[p.category] || p.category;
        const englishSeed = SEED_PRODUCT_BY_ID.get(p.id);
        // Upgrade seeded Bengali names/brands to English while keeping stock/prices intact
        if (englishSeed && (HAS_BENGALI_REGEX.test(p.name) || HAS_BENGALI_REGEX.test(p.brand))) {
          return {
            ...p,
            category: mappedCat,
            brand: englishSeed.brand,
            name: englishSeed.name,
          };
        }
        return {
          ...p,
          category: mappedCat,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));

    return {
      categories: migratedCategories,
      products: migratedProducts,
      customerDues: Array.isArray(parsed.customerDues)
        ? parsed.customerDues
        : INITIAL_SHOP_DATA.customerDues,
      ledgerEntries: Array.isArray(parsed.ledgerEntries)
        ? parsed.ledgerEntries
        : INITIAL_SHOP_DATA.ledgerEntries,
    };
  } catch {
    return INITIAL_SHOP_DATA;
  }
}

export function saveShopData(data: ShopDataState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.error("Failed to save to localStorage:", err);
  }
}

export function exportJsonBackup(data: ShopDataState): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const dateTag = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `chittabilas-backup-${dateTag}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportInventoryCsv(data: ShopDataState): void {
  const headers = [
    "ID",
    "ক্যাটাগরি",
    "ব্র্যান্ড / কোম্পানি",
    "পণ্যের নাম",
    "ক্রয়মূল্য (₹)",
    "বিক্রয়মূল্য (₹)",
    "বর্তমান স্টক",
    "ন্যূনতম স্টক",
    "মাসিক বিক্রি",
    "মোট বিনিয়োগ (₹)",
    "এক্সপায়ারি ডেট",
  ];

  const escapeCsv = (value: string | number) => {
    const str = String(value ?? "");
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = data.products.map((p) =>
    [
      p.id,
      p.category,
      p.brand,
      p.name,
      p.buyingPrice,
      p.sellingPrice,
      p.stock,
      p.reorderThreshold,
      p.monthlySalesVelocity,
      p.buyingPrice * p.stock,
      p.expiryDate || "",
    ]
      .map(escapeCsv)
      .join(",")
  );

  const csvContent = "\uFEFF" + [headers.map(escapeCsv).join(","), ...rows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const dateTag = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `chittabilas-stock-${dateTag}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
