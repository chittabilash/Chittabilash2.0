import { useEffect, useState } from "react";
import { User, signInWithPopup, signOut } from "firebase/auth";
import {
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { auth, googleProvider } from "../firebase";
import {
  createStaffUserInCloud,
  getAdminSetupStatus,
  verifyOperatorLogin,
  WorkspaceEnsureResult,
} from "../services/shopFirestore";
import { OperatorSession } from "../types";
import PWAInstallButton from "./PWAInstallButton";

interface AuthGateProps {
  firebaseUser: User | null;
  authReady: boolean;
  workspace: WorkspaceEnsureResult | null;
  workspaceLoading: boolean;
  workspaceError: string | null;
  onRetryWorkspace: () => void;
  onOperatorAuthenticated: (session: OperatorSession) => void;
}

export default function AuthGate({
  firebaseUser,
  authReady,
  workspace,
  workspaceLoading,
  workspaceError,
  onRetryWorkspace,
  onOperatorAuthenticated,
}: AuthGateProps) {
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const [setupLoading, setSetupLoading] = useState(false);
  const [needsFirstRunAdmin, setNeedsFirstRunAdmin] = useState(false);
  const [defaultAdminId, setDefaultAdminId] = useState("champak");

  // First-run admin setup form
  const [setupPassword, setSetupPassword] = useState("");
  const [setupConfirmPassword, setSetupConfirmPassword] = useState("");
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  // Operator login form
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!firebaseUser || !workspace?.authorized) {
      setNeedsFirstRunAdmin(false);
      return;
    }

    setSetupLoading(true);
    setFormError(null);
    getAdminSetupStatus("champak")
      .then((status) => {
        if (!active) return;
        setDefaultAdminId(status.adminId || "champak");
        setNeedsFirstRunAdmin(!status.hasEnvAdmin && !status.hasStoredAdminCred);
      })
      .catch((err) => {
        if (!active) return;
        setFormError(
          err instanceof Error
            ? err.message
            : "অ্যাডমিন স্ট্যাটাস যাচাই করা যায়নি।"
        );
      })
      .finally(() => {
        if (active) setSetupLoading(false);
      });

    return () => {
      active = false;
    };
  }, [firebaseUser, workspace?.authorized]);

  const handleGoogleLogin = async () => {
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const error = err as { code?: string; message?: string };
      const code = error.code || "";
      if (code === "auth/popup-closed-by-user") {
        setGoogleError("Google সাইন-ইন পপআপ বন্ধ করা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।");
      } else if (code === "auth/unauthorized-domain") {
        setGoogleError("এই ওয়েবসাইটের ডোমেইন Firebase-এ অনুমোদিত নয়। Firebase Console → Authentication → Settings → Authorized domains-এ chittabilash.github.io যোগ করুন।");
      } else if (code === "auth/popup-blocked") {
        setGoogleError("ব্রাউজার Google লগইন পপআপ আটকে দিয়েছে। Chrome-এ পপআপ অনুমতি দিন, অথবা অন্য ব্রাউজারে চেষ্টা করুন।");
      } else if (code === "auth/operation-not-allowed") {
        setGoogleError("Firebase Authentication-এ Google provider চালু নেই। Firebase Console → Authentication → Sign-in method থেকে Google চালু করুন।");
      } else if (code === "auth/network-request-failed") {
        setGoogleError("নেটওয়ার্ক সংযোগ ব্যর্থ হয়েছে। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন।");
      } else {
        setGoogleError(`Google সাইন-ইন ব্যর্থ: ${code || error.message || "অজানা ত্রুটি"}`);
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setFormError(null);
    setGoogleError(null);
    await signOut(auth);
  };

  const handleSwitchGoogleAccount = async () => {
    setFormError(null);
    setGoogleError(null);
    setGoogleBusy(true);
    try {
      await signOut(auth);
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes("popup-closed-by-user")) {
        setGoogleError("অন্য Google অ্যাকাউন্ট নির্বাচন করতে সমস্যা হয়েছে।");
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleFirstRunSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (setupPassword.length < 4) {
      setFormError("অ্যাডমিন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।");
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setFormError("দুটি পাসওয়ার্ড একরকম হয়নি। আবার মিলিয়ে লিখুন।");
      return;
    }

    setSubmitting(true);
    try {
      await createStaffUserInCloud({
        username: defaultAdminId,
        displayName: defaultAdminId,
        password: setupPassword,
        role: "admin",
        adminUsername: defaultAdminId,
      });
      onOperatorAuthenticated({
        username: defaultAdminId,
        displayName: defaultAdminId,
        role: "admin",
      });
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "অ্যাডমিন সেটআপ সম্পন্ন করা যায়নি।"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOperatorLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!username.trim() || !password) {
      setFormError("ইউজার আইডি ও পাসওয়ার্ড দুটিই লিখুন।");
      return;
    }
    setSubmitting(true);
    try {
      const result = await verifyOperatorLogin(username, password);
      if (result.ok === false) {
        setFormError(result.error);
        return;
      }
      onOperatorAuthenticated({
        username: result.profile.username,
        displayName: result.profile.displayName,
        role: result.profile.role,
      });
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "লগইন যাচাই করতে সমস্যা হয়েছে।"
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!authReady || (firebaseUser && workspaceLoading)) {
    return (
      <div className="min-h-screen bg-[#FCF8EE] flex items-center justify-center p-4">
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-8 max-w-sm w-full text-center space-y-3 shadow-sm">
          <img
            src={`${import.meta.env.BASE_URL}logo-chittabilas.png`}
            alt="চিত্তবিলাস লোগো"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover border border-[#E5C99B] mx-auto"
          />
          <h1 className="text-xl font-display font-bold text-[#6E0A37]">
            চিত্তবিলাস
          </h1>
          <p className="text-xs font-semibold text-[#B57810]">
            মন ছুঁয়ে যাক প্রতিটি পছন্দ
          </p>
          <p className="text-sm text-[#6B4C5A]">
            ক্লাউড ডাটাবেস সংযোগ যাচাই করা হচ্ছে...
          </p>
        </div>
      </div>
    );
  }

  // Step 1: Google Sign-In to establish verified Firebase session
  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-[#FCF8EE] flex items-center justify-center p-4">
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-6 sm:p-8 max-w-md w-full space-y-6 shadow-sm">
          <div className="space-y-2.5 text-center">
            <img
              src={`${import.meta.env.BASE_URL}logo-chittabilas.png`}
              alt="চিত্তবিলাস লোগো"
              referrerPolicy="no-referrer"
              className="w-24 h-24 rounded-2xl object-cover border border-[#E5C99B] mx-auto shadow-xs"
            />
            <div>
              <h1 className="text-2xl font-display font-bold text-[#6E0A37]">
                চিত্তবিলাস
              </h1>
              <p className="text-xs font-semibold text-[#B57810] mt-1">
                মন ছুঁয়ে যাক প্রতিটি পছন্দ
              </p>
            </div>
            <p className="text-sm text-[#5C3D4B]">
              ক্লাউড সিঙ্ক ও সুরক্ষিত লগইনের জন্য আপনার Google অ্যাকাউন্ট সংযুক্ত করুন। অ্যাপ আনইনস্টল বা ব্রাউজার রিফ্রেশ হলেও সমস্ত তথ্য সুরক্ষিত থাকবে।
            </p>
          </div>

          {googleError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">
              {googleError}
            </p>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={googleBusy}
              className="w-full py-3 px-4 min-h-[46px] text-sm font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#B5135B] hover:from-[#640932] hover:to-[#980E4B] disabled:opacity-60 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              <ShieldCheck className="w-4 h-4 text-[#F7D774]" />
              <span>
                {googleBusy ? "সংযুক্ত হচ্ছে..." : "Google দিয়ে সংযুক্ত হন"}
              </span>
            </button>
            <div className="flex justify-center">
              <PWAInstallButton compact />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Step 1b: Google account signed in, check authorization
  if (workspaceError || !workspace?.authorized) {
    return (
      <div className="min-h-screen bg-[#FCF8EE] flex items-center justify-center p-4">
        <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-6 sm:p-8 max-w-md w-full space-y-5 shadow-sm">
          <div className="space-y-2">
            <h1 className="text-xl font-display font-bold text-[#6E0A37]">
              অ্যাক্সেস অনুমোদন প্রয়োজন
            </h1>
            <p className="text-xs text-[#6B4C5A]">
              সংযুক্ত ইমেইল:{" "}
              <strong className="text-[#2A121E]">{firebaseUser.email}</strong>
            </p>
          </div>

          <p className="text-sm text-[#5C3D4B] leading-relaxed">
            {workspaceError
              ? workspaceError
              : workspace?.needsOwnerInit
              ? "দোকানের ক্লাউড ওয়ার্কস্পেস এখনও শুরু হয়নি। অনুগ্রহ করে প্রথমে মালিকের Google অ্যাকাউন্ট দিয়ে সাইন ইন করুন।"
              : "এই Google অ্যাকাউন্টটি এখনও দোকানের কর্মচারী তালিকায় অনুমোদিত নয়। অ্যাডমিন প্যানেল থেকে 'অনুমোদিত Google ইমেইল'-এ এই ইমেইলটি যোগ করলে এখান থেকেই লগইন করা যাবে।"}
          </p>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={onRetryWorkspace}
              disabled={googleBusy}
              className="flex-1 py-2.5 px-4 min-h-[44px] text-xs font-semibold text-white bg-[#8B0D47] hover:bg-[#700938] disabled:opacity-60 rounded-xl cursor-pointer"
            >
              আবার যাচাই করুন
            </button>
            <button
              type="button"
              onClick={handleSwitchGoogleAccount}
              disabled={googleBusy}
              className="flex-1 py-2.5 px-4 min-h-[44px] text-xs font-medium text-[#4A2B39] bg-[#F5EBDC] hover:bg-[#EADBC5] disabled:opacity-60 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{googleBusy ? "অপেক্ষা করুন..." : "অন্য অ্যাকাউন্ট"}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Step 2: Shop ID & Password Login (or First-Run Admin Claim)
  return (
    <div className="min-h-screen bg-[#FCF8EE] flex items-center justify-center p-4">
      <div className="bg-[#FFFEFA] border border-[#E7D5BC] rounded-2xl p-6 sm:p-8 max-w-md w-full space-y-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}logo-chittabilas.png`}
              alt="চিত্তবিলাস লোগো"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-xl object-cover border border-[#E5C99B] shrink-0"
            />
            <div>
              <h1 className="text-2xl font-display font-bold text-[#6E0A37]">
                চিত্তবিলাস
              </h1>
              <p className="text-xs font-semibold text-[#B57810]">
                মন ছুঁয়ে যাক প্রতিটি পছন্দ
              </p>
              <p className="text-xs text-[#6B4C5A] mt-0.5">
                {needsFirstRunAdmin
                  ? "প্রথমবার অ্যাডমিন অ্যাকাউন্ট সেটআপ"
                  : "আপনার ইউজার আইডি ও পাসওয়ার্ড দিয়ে প্রবেশ করুন"}
              </p>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FBF0D2] text-[#8B0D47] border border-[#E9C97B]/50 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
        </div>

        {setupLoading ? (
          <div className="py-8 text-center text-sm text-stone-500">
            অ্যাকাউন্ট তথ্য লোড হচ্ছে...
          </div>
        ) : needsFirstRunAdmin ? (
          workspace.isFirebaseAdmin ? (
            <form onSubmit={handleFirstRunSetup} className="space-y-4">
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 text-xs text-stone-700 space-y-1">
                <p className="font-semibold text-stone-900">
                  অ্যাডমিন আইডি: <span className="font-mono-num">{defaultAdminId}</span>
                </p>
                <p>
                  অ্যাডমিন অ্যাকাউন্ট সক্রিয় করতে আপনার পছন্দমতো পাসওয়ার্ড সেট করুন। পরে অ্যাডমিন প্যানেল থেকে নতুন কর্মচারী আইডি তৈরি ও পাসওয়ার্ড রিসেট করতে পারবেন।
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  অ্যাডমিন পাসওয়ার্ড সেট করুন *
                </label>
                <div className="relative">
                  <input
                    type={showSetupPassword ? "text" : "password"}
                    required
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড"
                    className="w-full pl-3.5 pr-11 py-2.5 min-h-[44px] text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowSetupPassword((p) => !p)}
                    aria-label="পাসওয়ার্ড দেখুন"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-stone-500 cursor-pointer"
                  >
                    {showSetupPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  পাসওয়ার্ড পুনরায় লিখুন *
                </label>
                <input
                  type={showSetupPassword ? "text" : "password"}
                  required
                  value={setupConfirmPassword}
                  onChange={(e) => setSetupConfirmPassword(e.target.value)}
                  placeholder="একই পাসওয়ার্ড আবার লিখুন"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
                />
              </div>

              {formError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 min-h-[46px] text-sm font-semibold text-white bg-rose-800 hover:bg-rose-900 disabled:opacity-60 rounded-xl cursor-pointer"
              >
                {submitting
                  ? "সেটআপ হচ্ছে..."
                  : "অ্যাডমিন অ্যাকাউন্ট তৈরি ও প্রবেশ করুন"}
              </button>
            </form>
          ) : (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 space-y-2">
              <p className="font-semibold">অ্যাডমিন সেটআপ বাকি আছে</p>
              <p>
                অনুগ্রহ করে দোকানের মালিককে বলুন তাঁর Google অ্যাকাউন্ট থেকে প্রথমবার অ্যাডমিন পাসওয়ার্ড সেটআপ করতে।
              </p>
            </div>
          )
        ) : (
          <form onSubmit={handleOperatorLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                ইউজার আইডি *
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="যেমন: champak"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
                autoFocus
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                পাসওয়ার্ড *
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="আপনার পাসওয়ার্ড লিখুন"
                  className="w-full pl-3.5 pr-11 py-2.5 min-h-[44px] text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label="পাসওয়ার্ড দেখুন"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-stone-500 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {formError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 min-h-[46px] text-sm font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#B5135B] hover:from-[#640932] hover:to-[#980E4B] disabled:opacity-60 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <UserCheck className="w-4 h-4 text-[#F7D774]" />
              <span>{submitting ? "যাচাই হচ্ছে..." : "লগইন করুন"}</span>
            </button>

            <p className="text-xs text-[#6B4C5A] text-center">
              পাসওয়ার্ড ভুলে গেলে অ্যাডমিনের সাথে যোগাযোগ করে রিসেট করে নিন।
            </p>
          </form>
        )}

        <div className="pt-3 border-t border-[#EAD9C3] flex items-center justify-between gap-2 text-xs text-[#6B4C5A]">
          <span className="truncate">ক্লাউড: {firebaseUser.email}</span>
          <button
            type="button"
            onClick={handleGoogleSignOut}
            className="text-[#8B0D47] font-medium hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            পরিবর্তন করুন
          </button>
        </div>
      </div>
    </div>
  );
}
