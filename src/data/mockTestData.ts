import {
  CustomerDue,
  DEFAULT_CATEGORIES,
  DueHistoryItem,
  LedgerEntry,
  Product,
  ShopDataState,
} from "../types";
import { formatINR } from "../utils/formatters";

interface MockProductTemplate {
  category: string;
  brand: string;
  name: string;
  buyingPrice: number;
  sellingPrice: number;
  reorderThreshold: number;
  perishable: boolean;
}

const MOCK_PRODUCT_POOL: MockProductTemplate[] = [
  {
    category: "Lipsticks",
    brand: "Lakmé",
    name: "9 to 5 Matte Lipstick (Ruby Rush)",
    buyingPrice: 340,
    sellingPrice: 510,
    reorderThreshold: 5,
    perishable: true,
  },
  {
    category: "Lipsticks",
    brand: "Maybelline",
    name: "SuperStay Vinyl Ink (Nude Shock)",
    buyingPrice: 410,
    sellingPrice: 649,
    reorderThreshold: 4,
    perishable: true,
  },
  {
    category: "Eyeliners & Kajal",
    brand: "Lakmé",
    name: "Eyeconic Waterproof Kajal",
    buyingPrice: 130,
    sellingPrice: 210,
    reorderThreshold: 6,
    perishable: true,
  },
  {
    category: "Eyeliners & Kajal",
    brand: "Swiss Beauty",
    name: "Bold Felt Tip Liquid Eyeliner",
    buyingPrice: 115,
    sellingPrice: 199,
    reorderThreshold: 5,
    perishable: true,
  },
  {
    category: "Creams & Facewash",
    brand: "Himalaya",
    name: "Purifying Neem Face Wash (150 ml)",
    buyingPrice: 145,
    sellingPrice: 205,
    reorderThreshold: 6,
    perishable: true,
  },
  {
    category: "Creams & Facewash",
    brand: "Pond's",
    name: "Super Light Gel Moisturizer (100 ml)",
    buyingPrice: 195,
    sellingPrice: 299,
    reorderThreshold: 5,
    perishable: true,
  },
  {
    category: "Perfumes & Deodorants",
    brand: "Bella Vita",
    name: "CEO Woman Eau De Parfum (100 ml)",
    buyingPrice: 380,
    sellingPrice: 599,
    reorderThreshold: 4,
    perishable: true,
  },
  {
    category: "Perfumes & Deodorants",
    brand: "Fogg",
    name: "Royal Body Spray (150 ml)",
    buyingPrice: 170,
    sellingPrice: 260,
    reorderThreshold: 6,
    perishable: true,
  },
  {
    category: "Earrings & Jhumka",
    brand: "Jaipur Craft",
    name: "Oxidized Silver Peacock Jhumka",
    buyingPrice: 120,
    sellingPrice: 260,
    reorderThreshold: 4,
    perishable: false,
  },
  {
    category: "Earrings & Jhumka",
    brand: "Navratna Collection",
    name: "Kundan & Pearl Chandbali Earrings",
    buyingPrice: 270,
    sellingPrice: 520,
    reorderThreshold: 3,
    perishable: false,
  },
  {
    category: "Bangles & Kada",
    brand: "Maharani Fashion",
    name: "Velvet & Stone Bridal Bangles Set",
    buyingPrice: 220,
    sellingPrice: 430,
    reorderThreshold: 3,
    perishable: false,
  },
  {
    category: "Bangles & Kada",
    brand: "Swarnali Imitation",
    name: "Gold Plated Meenakari Kada (Pair)",
    buyingPrice: 310,
    sellingPrice: 580,
    reorderThreshold: 3,
    perishable: false,
  },
  {
    category: "Notebooks & Diaries",
    brand: "Classmate",
    name: "A4 Spiral Notebook (172 Pages)",
    buyingPrice: 65,
    sellingPrice: 95,
    reorderThreshold: 12,
    perishable: false,
  },
  {
    category: "Notebooks & Diaries",
    brand: "Navneet",
    name: "Hardcover Executive Diary",
    buyingPrice: 160,
    sellingPrice: 255,
    reorderThreshold: 6,
    perishable: false,
  },
  {
    category: "Pens & Pencils",
    brand: "Parker",
    name: "Vector Standard Ball Pen",
    buyingPrice: 250,
    sellingPrice: 375,
    reorderThreshold: 4,
    perishable: false,
  },
  {
    category: "Pens & Pencils",
    brand: "Reynolds",
    name: "Trimax Gel Pen (Blue)",
    buyingPrice: 36,
    sellingPrice: 55,
    reorderThreshold: 10,
    perishable: false,
  },
  {
    category: "Office & Art Stationery",
    brand: "Camel",
    name: "Artist Acrylic Color Box (12 Shades)",
    buyingPrice: 205,
    sellingPrice: 310,
    reorderThreshold: 4,
    perishable: true,
  },
  {
    category: "Office & Art Stationery",
    brand: "Kangaro",
    name: "No. 10 Stapler & Pin Set",
    buyingPrice: 70,
    sellingPrice: 115,
    reorderThreshold: 5,
    perishable: false,
  },
];

const MOCK_CUSTOMERS = [
  { name: "মৌসুমি চ্যাটার্জি", phone: "9831456720" },
  { name: "অনির্বাণ সেনগুপ্ত", phone: "9433219804" },
  { name: "সুপর্ণা রায়", phone: "9051773412" },
  { name: "তন্ময় মুখার্জি", phone: "9874123098" },
  { name: "প্রিয়াঙ্কা বসু", phone: "9163884510" },
  { name: "সৌম্যজিৎ দাস", phone: "8910542371" },
];

const MOCK_EXPENSE_TITLES = [
  { title: "দোকানের ইলেকট্রিক বিল", category: "দোকান খরচ", min: 450, max: 950 },
  { title: "প্যাকেজিং ব্যাগ ও গিফট বক্স", category: "প্যাকেজিং", min: 220, max: 520 },
  { title: "পাইকারি মাল আনা ভাড়া", category: "পরিবহন", min: 150, max: 380 },
  { title: "দোকানের চা ও টিফিন খরচ", category: "বিবিধ খরচ", min: 80, max: 180 },
];

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function toYyyyMmDd(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function toRecentIso(daysAgo: number, hourOffset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(Math.max(9, Math.min(21, 11 + hourOffset)), randInt(0, 55), 0, 0);
  return d.toISOString();
}

export function generateRandomMockShopData(
  operatorUsername: string
): ShopDataState {
  const stamp = Date.now();
  const suffix = Math.random().toString(36).slice(2, 6);
  const actor = (operatorUsername || "admin").trim().slice(0, 40) || "admin";

  // 1. Pick 10-12 randomized products (prioritize mix of perishable and non-perishable)
  const perishablePool = shuffleArray(
    MOCK_PRODUCT_POOL.filter((p) => p.perishable)
  );
  const nonPerishablePool = shuffleArray(
    MOCK_PRODUCT_POOL.filter((p) => !p.perishable)
  );
  const selectedTemplates = shuffleArray([
    ...perishablePool.slice(0, 6),
    ...nonPerishablePool.slice(0, 5),
  ]);

  // Pre-assign expiry scenarios across perishable items so Expiry Alerts tab is always testable
  const perishableOffsets = [
    -randInt(10, 40), // expired
    randInt(6, 24), // critical (<= 30 days)
    randInt(45, 95), // soon (~2-3 months)
    randInt(110, 165), // soon (~4-5.5 months)
    randInt(240, 420), // safe (> 6 months)
    randInt(300, 540), // safe (> 6 months)
  ];
  let perishableCursor = 0;

  const products: Product[] = selectedTemplates.map((tpl, idx) => {
    const variance = 0.85 + Math.random() * 0.3; // 0.85x to 1.15x
    const buyingPrice = Math.max(20, Math.round((tpl.buyingPrice * variance) / 5) * 5);
    const markupMultiplier = 1.3 + Math.random() * 0.35;
    const sellingPrice = Math.max(
      buyingPrice + 15,
      Math.round((buyingPrice * markupMultiplier) / 5) * 5
    );
    const makeLowStock = idx % 3 === 0;
    const stock = makeLowStock
      ? randInt(1, Math.max(1, tpl.reorderThreshold))
      : randInt(tpl.reorderThreshold + 4, tpl.reorderThreshold + 24);
    const soldThisMonth = randInt(2, 16);
    const monthlySalesVelocity = Math.max(soldThisMonth, randInt(8, 35));

    const prod: Product = {
      id: `mock-prd-${stamp}-${idx}-${suffix}`,
      category: tpl.category,
      brand: tpl.brand,
      name: tpl.name,
      buyingPrice,
      sellingPrice,
      stock,
      reorderThreshold: tpl.reorderThreshold,
      monthlySalesVelocity,
      soldThisMonth,
      updatedBy: actor,
      updatedAt: new Date().toISOString(),
    };

    if (tpl.perishable) {
      const offset =
        perishableOffsets[perishableCursor % perishableOffsets.length];
      perishableCursor += 1;
      prod.expiryDate = toYyyyMmDd(offset);
    }

    return prod;
  });

  // 2. Generate 3-4 randomized customer dues
  const pickedCustomers = shuffleArray(MOCK_CUSTOMERS).slice(0, randInt(3, 4));
  const customerDues: CustomerDue[] = pickedCustomers.map((cust, idx) => {
    const linkedProd = products[idx % products.length];
    const creditTotal = randInt(350, 1400);
    const paidPart = Math.random() > 0.45 ? randInt(100, Math.floor(creditTotal * 0.5)) : 0;
    const remainingDue = Math.max(50, creditTotal - paidPart);
    const txDate = toRecentIso(randInt(0, 4), idx);

    const history: DueHistoryItem[] = [];
    if (paidPart > 0) {
      history.push({
        id: `mock-dh-pay-${stamp}-${idx}-${suffix}`,
        date: txDate,
        type: "payment",
        amount: paidPart,
        note: `মক আংশিক জমা (${actor})`,
      });
    }
    history.push({
      id: `mock-dh-sale-${stamp}-${idx}-${suffix}`,
      date: toRecentIso(randInt(1, 5), idx),
      type: "credit_sale",
      amount: creditTotal,
      note: `${linkedProd.name} বাকি বিক্রি (${actor})`,
    });

    return {
      id: `mock-due-${stamp}-${idx}-${suffix}`,
      customerName: cust.name,
      phone: cust.phone,
      totalDue: remainingDue,
      lastTransactionDate: txDate,
      history,
      updatedBy: actor,
    };
  });

  // 3. Generate 7-9 randomized ledger entries (cash sales, due collections, expenses)
  const ledgerEntries: LedgerEntry[] = [];
  const saleCount = randInt(4, 5);

  for (let i = 0; i < saleCount; i++) {
    const prod = products[(i * 2) % products.length];
    const qty = randInt(1, 3);
    const amount = prod.sellingPrice * qty;
    const realizedCost = prod.buyingPrice * qty;
    const daysAgo = i === 0 ? 0 : randInt(0, 6);

    ledgerEntries.push({
      id: `mock-ldg-sale-${stamp}-${i}-${suffix}`,
      date: toRecentIso(daysAgo, i),
      type: "cash_sale",
      title: `${prod.name} × ${qty}`,
      partyOrCategory: i % 2 === 0 ? "নগদ ক্রেতা" : pickedCustomers[i % pickedCustomers.length].name,
      amount,
      realizedCost,
      note: "মক নগদ বিক্রি",
      soldBy: actor,
      productId: prod.id,
      productName: prod.name,
      quantity: qty,
    });
  }

  // Due collection entry
  const dueCust = customerDues[0];
  if (dueCust) {
    const collectAmt = Math.round(randInt(150, 400) / 10) * 10;
    ledgerEntries.push({
      id: `mock-ldg-due-${stamp}-0-${suffix}`,
      date: toRecentIso(randInt(0, 2), 3),
      type: "due_collection",
      title: `বাকি আদায় — ${dueCust.customerName}`,
      partyOrCategory: dueCust.customerName,
      amount: collectAmt,
      realizedCost: Math.round(collectAmt * 0.65),
      note: `মক বাকি আদায় (${formatINR(collectAmt)})`,
      soldBy: actor,
    });
  }

  // 1-2 expense entries
  const pickedExpenses = shuffleArray(MOCK_EXPENSE_TITLES).slice(0, 2);
  pickedExpenses.forEach((exp, idx) => {
    const amt = Math.round(randInt(exp.min, exp.max) / 10) * 10;
    ledgerEntries.push({
      id: `mock-ldg-exp-${stamp}-${idx}-${suffix}`,
      date: toRecentIso(randInt(0, 5), idx + 2),
      type: "expense",
      title: exp.title,
      partyOrCategory: exp.category,
      amount: amt,
      realizedCost: 0,
      note: "মক দোকান খরচ",
      soldBy: actor,
    });
  });

  return {
    categories: [...DEFAULT_CATEGORIES],
    products,
    customerDues,
    ledgerEntries,
  };
}
