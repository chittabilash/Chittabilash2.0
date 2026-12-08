import { useState } from "react";
import { signInWithCustomToken } from "firebase/auth";
import { Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { auth } from "../firebase";
import { verifyOperatorLogin } from "../services/shopFirestore";
import { OperatorSession } from "../types";
import PWAInstallButton from "./PWAInstallButton";

interface AuthGateProps {
  authReady: boolean;
  authError: string | null;
  onOperatorAuthenticated: (session: OperatorSession) => void;
}

export default function AuthGate({
  authReady,
  authError,
  onOperatorAuthenticated,
}: AuthGateProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!username.trim() || !password) {
      setFormError("ইউজার আইডি ও পাসওয়ার্ড দুটিই লিখুন।");
      return;
    }
    setSubmitting(true);
    try {
      const result = await verifyOperatorLogin(username, password);
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      await signInWithCustomToken(auth, result.customToken);
      onOperatorAuthenticated({
        username: result.profile.username,
        displayName: result.profile.displayName,
        role: result.profile.role,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "লগইন সম্পন্ন করা যায়নি।");
    } finally {
      setSubmitting(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FCF8EE] flex items-center justify-center p-4">
        <div className="text-sm text-[#6B4C5A]">নিরাপদ লগইন প্রস্তুত হচ্ছে...</div>
      </div>
    );
  }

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
          <h1 className="text-2xl font-display font-bold text-[#6E0A37]">চিত্তবিলাস</h1>
          <p className="text-xs font-semibold text-[#B57810]">মন ছুঁয়ে যাক প্রতিটি পছন্দ</p>
          <p className="text-sm text-[#5C3D4B]">অ্যাডমিনের দেওয়া ইউজার আইডি ও পাসওয়ার্ড দিয়ে প্রবেশ করুন</p>
        </div>

        {(authError || formError) && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">
            {formError || authError}
          </p>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">ইউজার আইডি *</label>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="আপনার ইউজার আইডি"
              className="w-full px-3.5 py-3 min-h-[48px] text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">পাসওয়ার্ড *</label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="আপনার পাসওয়ার্ড"
                className="w-full pl-3.5 pr-12 py-3 min-h-[48px] text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:border-rose-800"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label="পাসওয়ার্ড দেখুন"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-stone-500 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 min-h-[48px] text-sm font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#B5135B] hover:from-[#640932] hover:to-[#980E4B] disabled:opacity-60 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm"
          >
            <ShieldCheck className="w-4 h-4 text-[#F7D774]" />
            {submitting ? "লগইন হচ্ছে..." : "লগইন করুন"}
          </button>
        </form>
        <div className="flex items-center justify-center gap-2 text-xs text-[#6B4C5A]">
          <KeyRound className="w-4 h-4 text-[#8B0D47]" />
          <span>অ্যাকাউন্ট অ্যাডমিন তৈরি ও নিয়ন্ত্রণ করেন</span>
        </div>
        <div className="flex justify-center"><PWAInstallButton compact /></div>
      </div>
    </div>
  );
}
