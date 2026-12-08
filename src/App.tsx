import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged, User } from "firebase/auth";
import {
  BookOpen,
  CalendarClock,
  Camera,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Package,
  Plus,
  Shield,
  ShoppingBag,
  Sparkles,
  Users,
} from "lucide-react";
import AdminModal from "./components/AdminModal";
import AnalyzerTab from "./components/AnalyzerTab";
import AuthGate from "./components/AuthGate";
import DashboardTab from "./components/DashboardTab";
import DuesTab from "./components/DuesTab";
import ExpiryAlertsTab from "./components/ExpiryAlertsTab";
import LedgerTab from "./components/LedgerTab";
import ProductModal from "./components/ProductModal";
import ReportsTab from "./components/ReportsTab";
import SaleModal from "./components/SaleModal";
import StockTab from "./components/StockTab";
import { INITIAL_SHOP_DATA } from "./data/seedData";
import { auth, testConnection } from "./firebase";
import {
  addCategoryInCloud,
  addExpenseInCloud,
  adjustStockInCloud,
  deleteLedgerEntryInCloud,
  deleteProductInCloud,
  ensureShopWorkspace,
  importShopDataToCloud,
  receiveDuePaymentInCloud,
  recordSaleInCloud,
  saveProductInCloud,
  subscribeShopData,
  updateAiVelocitiesInCloud,
  WorkspaceEnsureResult,
} from "./services/shopFirestore";
import {
  AllowedEmailRecord,
  DEFAULT_CATEGORIES,
  OperatorSession,
  Product,
  ShopDataState,
  StaffProfile,
  TabId,
} from "./types";
import { evaluateProductExpiry, formatINR } from "./utils/formatters";
import { exportInventoryCsv, exportJsonBackup } from "./utils/storage";

const NAV_TABS: {
  id: TabId;
  label: string;
  mobileLabel: string;
  icon: typeof LayoutDashboard;
}[] = [
  {
    id: "dashboard",
    label: "ড্যাশবোর্ড",
    mobileLabel: "ড্যাশবোর্ড",
    icon: LayoutDashboard,
  },
  {
    id: "stock",
    label: "ক্যাটাগরি ও স্টক",
    mobileLabel: "স্টক",
    icon: Package,
  },
  {
    id: "expiry",
    label: "এক্সপায়ারি অ্যালার্ট",
    mobileLabel: "মেয়াদ",
    icon: CalendarClock,
  },
  {
    id: "analyzer",
    label: "এআই অ্যানালাইজার",
    mobileLabel: "এআই",
    icon: Sparkles,
  },
  {
    id: "dues",
    label: "বাকি খাতা",
    mobileLabel: "বাকি",
    icon: Users,
  },
  {
    id: "ledger",
    label: "হিসাব খাতা",
    mobileLabel: "হিসাব",
    icon: BookOpen,
  },
  {
    id: "reports",
    label: "রিপোর্ট",
    mobileLabel: "রিপোর্ট",
    icon: FileSpreadsheet,
  },
];

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [workspace, setWorkspace] = useState<WorkspaceEnsureResult | null>(
    null
  );
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Operator session kept strictly in memory (never in localStorage/sessionStorage)
  const [operatorSession, setOperatorSession] =
    useState<OperatorSession | null>(null);

  const [shopData, setShopData] = useState<ShopDataState>({
    categories: [...DEFAULT_CATEGORIES],
    products: [],
    customerDues: [],
    ledgerEntries: [],
  });
  const [staffProfiles, setStaffProfiles] = useState<StaffProfile[]>([]);
  const [allowedEmails, setAllowedEmails] = useState<AllowedEmailRecord[]>([]);

  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [showAdminModal, setShowAdminModal] = useState(false);

  const [productModalState, setProductModalState] = useState<{
    open: boolean;
    editingProduct: Product | null;
    presetCategory?: string;
    autoFocusScanner?: boolean;
  }>({ open: false, editingProduct: null });

  const [saleModalState, setSaleModalState] = useState<{
    open: boolean;
    initialProductId?: string;
  }>({ open: false });

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => setToastMessage(msg);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setWorkspace(null);
        setWorkspaceError(null);
        setOperatorSession(null);
      }
    });
    return () => unsubAuth();
  }, []);

  const verifyWorkspace = useCallback(async (user: User) => {
    setWorkspaceLoading(true);
    setWorkspaceError(null);
    try {
      void testConnection();
      const result = await ensureShopWorkspace(user);
      setWorkspace(result);
    } catch (err) {
      setWorkspace(null);
      const raw = err instanceof Error ? err.message : String(err);
      if (
        raw.toLowerCase().includes("offline") ||
        raw.toLowerCase().includes("unavailable") ||
        raw.toLowerCase().includes("network")
      ) {
        setWorkspaceError(
          "ক্লাউড ডাটাবেসে সংযোগ করতে সাময়িক সমস্যা হচ্ছে। আপনার ইন্টারনেট সংযোগ পরীক্ষা করে 'আবার যাচাই করুন' বোতামে চাপ দিন।"
        );
      } else {
        setWorkspaceError(
          raw || "দোকানের ক্লাউড ওয়ার্কস্পেস লোড করা যায়নি।"
        );
      }
    } finally {
      setWorkspaceLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && firebaseUser) {
      void verifyWorkspace(firebaseUser);
    }
  }, [authReady, firebaseUser, verifyWorkspace]);

  // Subscribe to live Firestore updates when workspace + operator login are active
  useEffect(() => {
    if (
      !authReady ||
      !firebaseUser ||
      !workspace?.authorized ||
      !operatorSession
    ) {
      return;
    }

    const unsub = subscribeShopData({
      isFirebaseAdmin: workspace.isFirebaseAdmin,
      onCategories: (categories) =>
        setShopData((prev) => ({ ...prev, categories })),
      onProducts: (products) => setShopData((prev) => ({ ...prev, products })),
      onDues: (customerDues) =>
        setShopData((prev) => ({ ...prev, customerDues })),
      onLedger: (ledgerEntries) =>
        setShopData((prev) => ({ ...prev, ledgerEntries })),
      onStaffProfiles: setStaffProfiles,
      onAllowedEmails: setAllowedEmails,
    });

    return () => unsub();
  }, [
    authReady,
    firebaseUser,
    workspace?.authorized,
    workspace?.isFirebaseAdmin,
    operatorSession,
  ]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const activeUsername = operatorSession?.username || "staff";

  const handleAddCategory = async (categoryName: string) => {
    try {
      await addCategoryInCloud(categoryName, activeUsername);
      showToast(`"${categoryName}" ক্যাটাগরি ক্লাউডে যোগ হয়েছে`);
    } catch {
      showToast("ক্যাটাগরি যোগ করতে সমস্যা হয়েছে");
    }
  };

  const handleSaveProduct = async (
    productData: Omit<Product, "id" | "updatedAt">,
    existingId?: string
  ) => {
    try {
      await saveProductInCloud(productData, activeUsername, existingId);
      setProductModalState({ open: false, editingProduct: null });
      showToast(
        existingId ? "পণ্যের তথ্য আপডেট হয়েছে" : "নতুন পণ্য ক্লাউডে যোগ হয়েছে"
      );
    } catch {
      showToast("পণ্য সংরক্ষণ করতে সমস্যা হয়েছে");
    }
  };

  const handleAdjustStock = async (productId: string, delta: number) => {
    const prod = shopData.products.find((p) => p.id === productId);
    if (!prod) return;
    try {
      await adjustStockInCloud(prod, delta, activeUsername);
    } catch {
      showToast("স্টক আপডেট করতে সমস্যা হয়েছে");
    }
  };

  const handleQuickRestock = async (productId: string, addQty: number) => {
    await handleAdjustStock(productId, addQty);
    showToast(`স্টকে +${addQty} পিস যোগ করা হয়েছে`);
  };

  const handleDeleteProduct = async (productId: string) => {
    try {
      await deleteProductInCloud(productId);
      showToast("পণ্য তালিকা থেকে মুছে ফেলা হয়েছে");
    } catch {
      showToast("পণ্য মুছতে সমস্যা হয়েছে");
    }
  };

  const handleSubmitSale = async (payload: {
    productId: string;
    quantity: number;
    unitPrice: number;
    paymentMode: "cash" | "credit";
    customerName: string;
    phone: string;
    paidNow: number;
  }) => {
    const product = shopData.products.find((p) => p.id === payload.productId);
    if (!product) return;

    try {
      const { dueAmount, totalBill } = await recordSaleInCloud({
        product,
        customerDues: shopData.customerDues,
        quantity: payload.quantity,
        unitPrice: payload.unitPrice,
        paymentMode: payload.paymentMode,
        customerName: payload.customerName,
        phone: payload.phone,
        paidNow: payload.paidNow,
        operatorUsername: activeUsername,
      });

      setSaleModalState({ open: false });
      showToast(
        dueAmount > 0
          ? `বিক্রি সেভ হয়েছে · বাকি ${formatINR(dueAmount)} খাতায় যোগ হয়েছে`
          : `নগদ বিক্রি ${formatINR(totalBill)} সফলভাবে যোগ হয়েছে`
      );
    } catch {
      showToast("বিক্রি নথিভুক্ত করতে সমস্যা হয়েছে");
    }
  };

  const handleReceiveDuePayment = async (
    customerId: string,
    amount: number,
    note: string
  ) => {
    const customer = shopData.customerDues.find((c) => c.id === customerId);
    if (!customer) return;

    try {
      await receiveDuePaymentInCloud({
        customer,
        amount,
        note,
        operatorUsername: activeUsername,
      });
      showToast(
        `${customer.customerName}-এর ${formatINR(amount)} জমা হিসাব খাতায় যোগ হয়েছে`
      );
    } catch {
      showToast("বাকি জমা সংরক্ষণ করতে সমস্যা হয়েছে");
    }
  };

  const handleAddExpense = async (
    title: string,
    category: string,
    amount: number,
    note: string
  ) => {
    try {
      await addExpenseInCloud({
        title,
        category,
        amount,
        note,
        operatorUsername: activeUsername,
      });
      showToast(`খরচ ${formatINR(amount)} হিসাব খাতায় যোগ হয়েছে`);
    } catch {
      showToast("খরচ যোগ করতে সমস্যা হয়েছে");
    }
  };

  const handleDeleteLedgerEntry = async (id: string) => {
    try {
      await deleteLedgerEntryInCloud(id);
      showToast("হিসাব এন্ট্রি মুছে ফেলা হয়েছে");
    } catch {
      showToast("হিসাব এন্ট্রি মুছতে সমস্যা হয়েছে");
    }
  };

  const handleImportJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(
          String(reader.result || "{}")
        ) as Partial<ShopDataState>;
        if (!Array.isArray(parsed.products)) {
          throw new Error("Invalid backup file");
        }
        await importShopDataToCloud(
          {
            categories:
              Array.isArray(parsed.categories) && parsed.categories.length > 0
                ? parsed.categories
                : INITIAL_SHOP_DATA.categories,
            products: parsed.products,
            customerDues: Array.isArray(parsed.customerDues)
              ? parsed.customerDues
              : [],
            ledgerEntries: Array.isArray(parsed.ledgerEntries)
              ? parsed.ledgerEntries
              : [],
          },
          activeUsername
        );
        showToast("ব্যাকআপ থেকে সমস্ত ডেটা ক্লাউডে রিস্টোর হয়েছে");
      } catch {
        showToast("সঠিক JSON ব্যাকআপ ফাইল নির্বাচন করুন");
      }
    };
    reader.readAsText(file);
  };

  const handleUpdateAiVelocities = async (
    predictions: Array<{
      id: string;
      estimatedMonthlySales: number;
      demandNote: string;
    }>
  ) => {
    try {
      await updateAiVelocitiesInCloud(
        shopData.products,
        predictions,
        activeUsername
      );
      showToast("এআই বিক্রয় গতি বিশ্লেষণ ক্লাউডে আপডেট হয়েছে");
    } catch {
      showToast("এআই বিশ্লেষণ সংরক্ষণ করতে সমস্যা হয়েছে");
    }
  };

  if (
    !authReady ||
    !firebaseUser ||
    workspaceLoading ||
    !workspace?.authorized ||
    !operatorSession
  ) {
    return (
      <AuthGate
        firebaseUser={firebaseUser}
        authReady={authReady}
        workspace={workspace}
        workspaceLoading={workspaceLoading}
        workspaceError={workspaceError}
        onRetryWorkspace={() => {
          if (firebaseUser) void verifyWorkspace(firebaseUser);
        }}
        onOperatorAuthenticated={setOperatorSession}
      />
    );
  }

  const expiryAlertCount = shopData.products.filter(
    (p) => evaluateProductExpiry(p.expiryDate).isWithinSixMonthsOrExpired
  ).length;

  return (
    <div className="min-h-screen bg-[#FCF8EE] text-[#2A121E] pb-36 md:pb-24">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FFFEFA]/95 backdrop-blur-md border-b border-[#E6D3B8] border-t-2 border-t-[#8B0D47]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 lg:gap-5">
          {/* Zone 1: Brand Logo + Wordmark + Active User */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("dashboard")}
              className="inline-flex items-center gap-2 text-lg sm:text-2xl font-display font-bold tracking-tight text-[#6E0A37] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <img
                src={`${import.meta.env.BASE_URL}logo-chittabilas.png`}
                alt="চিত্তবিলাস লোগো"
                referrerPolicy="no-referrer"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-cover border border-[#DFC39D] shrink-0"
              />
              <span>চিত্তবিলাস</span>
            </button>
            <span className="hidden xl:inline text-xs font-medium text-[#6B4C5A] whitespace-nowrap">
              ({operatorSession.username})
            </span>
          </div>

          {/* Zone 2: Desktop Navigation Tabs */}
          <nav
            aria-label="মূল নেভিগেশন"
            className="hidden md:flex items-center gap-3 lg:gap-5 overflow-x-auto"
          >
            {NAV_TABS.map((tab) => {
              const active = activeTab === tab.id;
              const showCount = tab.id === "expiry" && expiryAlertCount > 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "text-[#8B0D47] font-semibold"
                      : "text-[#6B4C5A] hover:text-[#2A121E]"
                  }`}
                >
                  {tab.label}
                  {showCount && (
                    <span className="ml-1 font-mono-num text-xs text-[#B5135B] font-semibold">
                      ({expiryAlertCount})
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-[#8B0D47] to-[#D49317]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Header Action Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {operatorSession.role === "admin" && (
              <button
                type="button"
                onClick={() => setShowAdminModal(true)}
                title="অ্যাডমিন প্যানেল"
                className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 min-h-[40px] text-xs font-semibold text-[#7A0C3E] bg-[#FBF0D2] hover:bg-[#F5E0A8] border border-[#E5C675]/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5 text-[#B57810]" />
                <span className="hidden sm:inline">অ্যাডমিন</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setProductModalState({
                  open: true,
                  editingProduct: null,
                  autoFocusScanner: true,
                })
              }
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-[40px] text-xs font-medium text-[#4A2B39] bg-[#F6ECDC] hover:bg-[#EDE0CA] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-[#8B0D47]" />
              <span className="hidden lg:inline">ফটো স্ক্যান (AI)</span>
              <span className="lg:hidden">স্ক্যান</span>
            </button>

            <button
              type="button"
              onClick={() => setSaleModalState({ open: true })}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-[40px] text-xs font-semibold text-[#2A121E] border border-[#DFCBB3] bg-white hover:bg-[#FAF3E3] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-emerald-700" />
              <span className="hidden sm:inline">বিক্রি এন্ট্রি</span>
              <span className="sm:hidden">বিক্রি</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setProductModalState({
                  open: true,
                  editingProduct: null,
                  autoFocusScanner: false,
                })
              }
              className="inline-flex items-center gap-1 px-2.5 sm:px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#B5135B] hover:from-[#640932] hover:to-[#980E4B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#F7D774]" />
              <span className="hidden lg:inline">নতুন প্রোডাক্ট</span>
              <span className="lg:hidden">পণ্য</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAdminModal(false);
                setOperatorSession(null);
              }}
              aria-label="লগআউট"
              title={`লগআউট (${operatorSession.username})`}
              className="w-10 h-10 flex items-center justify-center text-[#6B4C5A] hover:text-[#8B0D47] hover:bg-[#FAF2E4] rounded-lg transition-colors shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {activeTab === "dashboard" && (
          <DashboardTab
            products={shopData.products}
            customerDues={shopData.customerDues}
            ledgerEntries={shopData.ledgerEntries}
            onNavigateTab={setActiveTab}
            onExportJson={() => {
              exportJsonBackup(shopData);
              showToast("JSON ব্যাকআপ ডাউনলোড শুরু হয়েছে");
            }}
            onExportCsv={() => {
              exportInventoryCsv(shopData);
              showToast("CSV স্টক তালিকা ডাউনলোড হয়েছে");
            }}
            onImportJson={handleImportJson}
          />
        )}

        {activeTab === "stock" && (
          <StockTab
            categories={shopData.categories}
            products={shopData.products}
            onAddCategory={handleAddCategory}
            onAdjustStock={handleAdjustStock}
            onEditProduct={(product) =>
              setProductModalState({
                open: true,
                editingProduct: product,
                autoFocusScanner: false,
              })
            }
            onDeleteProduct={handleDeleteProduct}
            onQuickSell={(productId) =>
              setSaleModalState({ open: true, initialProductId: productId })
            }
            onOpenNewProduct={(presetCategory) =>
              setProductModalState({
                open: true,
                editingProduct: null,
                presetCategory,
                autoFocusScanner: false,
              })
            }
          />
        )}

        {activeTab === "expiry" && (
          <ExpiryAlertsTab
            products={shopData.products}
            onEditProduct={(product) =>
              setProductModalState({
                open: true,
                editingProduct: product,
                autoFocusScanner: false,
              })
            }
            onQuickSell={(productId) =>
              setSaleModalState({ open: true, initialProductId: productId })
            }
            onNavigateStock={() => setActiveTab("stock")}
          />
        )}

        {activeTab === "analyzer" && (
          <AnalyzerTab
            products={shopData.products}
            onQuickRestock={handleQuickRestock}
            onUpdateAiVelocities={handleUpdateAiVelocities}
          />
        )}

        {activeTab === "dues" && (
          <DuesTab
            customerDues={shopData.customerDues}
            onReceivePayment={handleReceiveDuePayment}
          />
        )}

        {activeTab === "ledger" && (
          <LedgerTab
            ledgerEntries={shopData.ledgerEntries}
            onAddExpense={handleAddExpense}
            onDeleteLedgerEntry={handleDeleteLedgerEntry}
          />
        )}

        {activeTab === "reports" && (
          <ReportsTab
            ledgerEntries={shopData.ledgerEntries}
            onNotify={showToast}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (7 tabs, compact height) */}
      <nav
        aria-label="মোবাইল নেভিগেশন"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FFFEFA]/95 backdrop-blur-md border-t border-[#E6D3B8] grid grid-cols-7 h-14"
      >
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors cursor-pointer ${
                active ? "text-[#8B0D47] font-semibold" : "text-[#6B4C5A]"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] leading-tight whitespace-nowrap">
                {tab.mobileLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Large Bottom Sale Entry CTA Button */}
      <div className="fixed bottom-16 left-4 right-4 md:left-auto md:bottom-6 md:right-6 z-30 pointer-events-none flex justify-end">
        <button
          type="button"
          onClick={() => setSaleModalState({ open: true })}
          className="pointer-events-auto w-full md:w-auto px-7 py-3.5 min-h-[54px] text-base font-bold text-white bg-gradient-to-r from-[#7A0C3E] via-[#9E1151] to-[#C21863] hover:from-[#640932] hover:to-[#A31252] border-2 border-[#E9BD54]/70 rounded-2xl shadow-xl inline-flex items-center justify-center gap-2.5 transition-transform active:scale-[0.99] whitespace-nowrap cursor-pointer"
        >
          <ShoppingBag className="w-5 h-5 text-[#F9DE86] shrink-0" />
          <span>বিক্রি যুক্ত করুন</span>
        </button>
      </div>

      {/* Admin Panel Modal */}
      {showAdminModal && operatorSession.role === "admin" && (
        <AdminModal
          operator={operatorSession}
          isFirebaseAdmin={workspace.isFirebaseAdmin}
          staffProfiles={staffProfiles}
          allowedEmails={allowedEmails}
          onClose={() => setShowAdminModal(false)}
          onDataResetSuccess={() =>
            setShopData({
              categories: [...DEFAULT_CATEGORIES],
              products: [],
              customerDues: [],
              ledgerEntries: [],
            })
          }
          onNotify={showToast}
        />
      )}

      {/* Product / AI Scanner Modal */}
      {productModalState.open && (
        <ProductModal
          categories={shopData.categories}
          initialProduct={productModalState.editingProduct}
          presetCategory={productModalState.presetCategory}
          autoFocusScanner={productModalState.autoFocusScanner}
          onClose={() =>
            setProductModalState({ open: false, editingProduct: null })
          }
          onSave={handleSaveProduct}
        />
      )}

      {/* Sales Entry Modal */}
      {saleModalState.open && (
        <SaleModal
          products={shopData.products}
          customerDues={shopData.customerDues}
          initialProductId={saleModalState.initialProductId}
          onClose={() => setSaleModalState({ open: false })}
          onSubmitSale={handleSubmitSale}
        />
      )}

      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-32 md:bottom-24 right-4 z-50 bg-[#2A121E] text-[#FCF8EE] border border-[#D49317]/50 text-xs sm:text-sm font-medium px-4 py-3 rounded-xl shadow-lg max-w-sm">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
