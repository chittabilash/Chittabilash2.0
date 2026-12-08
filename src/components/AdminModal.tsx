import { useState } from "react";
import {
  AlertTriangle,
  Dices,
  Eye,
  EyeOff,
  KeyRound,
  MailPlus,
  RotateCcw,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  addAllowedEmailInCloud,
  BOOTSTRAP_OWNER_EMAIL,
  BOOTSTRAP_OWNER_EMAILS,
  createStaffUserInCloud,
  deleteStaffUserInCloud,
  insertRandomMockDataInCloud,
  removeAllowedEmailInCloud,
  resetAllShopDataInCloud,
  resetStaffPasswordInCloud,
  toggleStaffActiveInCloud,
} from "../services/shopFirestore";
import {
  AllowedEmailRecord,
  OperatorSession,
  StaffProfile,
  StaffRole,
} from "../types";

interface AdminModalProps {
  operator: OperatorSession;
  isFirebaseAdmin: boolean;
  staffProfiles: StaffProfile[];
  allowedEmails: AllowedEmailRecord[];
  onClose: () => void;
  onDataResetSuccess: () => void;
  onNotify: (message: string) => void;
}

export default function AdminModal({
  operator,
  isFirebaseAdmin,
  staffProfiles,
  allowedEmails,
  onClose,
  onDataResetSuccess,
  onNotify,
}: AdminModalProps) {
  const [activeSection, setActiveSection] = useState<
    "users" | "create" | "devices" | "reset"
  >("users");

  // Two-step confirmation popup state (0 = closed, 1 = first confirm, 2 = final confirm)
  const [confirmPopupStep, setConfirmPopupStep] = useState<0 | 1 | 2>(0);
  const [fullResetBusy, setFullResetBusy] = useState(false);

  // Mock test data state (removable later)
  const [mockBusy, setMockBusy] = useState(false);
  const [mockFeedback, setMockFeedback] = useState<string | null>(null);

  // Create user state
  const [newUsername, setNewUsername] = useState("");
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<StaffRole>("staff");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Reset password state
  const [resetTargetUsername, setResetTargetUsername] = useState<string | null>(
    null
  );
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  // Confirm delete state
  const [confirmDeleteUsername, setConfirmDeleteUsername] = useState<
    string | null
  >(null);

  // Allowed Google emails state
  const [newAllowedEmail, setNewAllowedEmail] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreateBusy(true);
    try {
      await createStaffUserInCloud({
        username: newUsername,
        displayName: newDisplayName || newUsername,
        password: newPassword,
        role: newRole,
        adminUsername: operator.username,
      });
      onNotify(`নতুন ইউজার "${newUsername.trim()}" তৈরি হয়েছে`);
      setNewUsername("");
      setNewDisplayName("");
      setNewPassword("");
      setNewRole("staff");
      setActiveSection("users");
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "নতুন ইউজার তৈরি করা যায়নি।"
      );
    } finally {
      setCreateBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetUsername) return;
    setResetBusy(true);
    try {
      await resetStaffPasswordInCloud({
        username: resetTargetUsername,
        newPassword: resetPasswordValue,
        adminUsername: operator.username,
      });
      onNotify(`"${resetTargetUsername}"-এর পাসওয়ার্ড পরিবর্তন হয়েছে`);
      setResetTargetUsername(null);
      setResetPasswordValue("");
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : "পাসওয়ার্ড পরিবর্তন করতে সমস্যা হয়েছে"
      );
    } finally {
      setResetBusy(false);
    }
  };

  const handleToggleActive = async (profile: StaffProfile) => {
    try {
      await toggleStaffActiveInCloud(profile, !profile.isActive);
      onNotify(
        !profile.isActive
          ? `"${profile.username}" অ্যাকাউন্ট সক্রিয় হয়েছে`
          : `"${profile.username}" অ্যাকাউন্ট নিষ্ক্রিয় করা হয়েছে`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "স্ট্যাটাস পরিবর্তন করা যায়নি"
      );
    }
  };

  const handleDeleteUser = async (username: string) => {
    try {
      await deleteStaffUserInCloud(username);
      setConfirmDeleteUsername(null);
      onNotify(`"${username}" ইউজার মুছে ফেলা হয়েছে`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "ইউজার মুছে ফেলা যায়নি"
      );
    }
  };

  const handleAddAllowedEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError(null);
    setEmailBusy(true);
    try {
      await addAllowedEmailInCloud(newAllowedEmail, operator.username);
      onNotify(`"${newAllowedEmail.trim().toLowerCase()}" অনুমোদিত হয়েছে`);
      setNewAllowedEmail("");
    } catch (err) {
      setEmailError(
        err instanceof Error ? err.message : "ইমেইল যোগ করা যায়নি।"
      );
    } finally {
      setEmailBusy(false);
    }
  };

  const handleRemoveAllowedEmail = async (email: string) => {
    try {
      await removeAllowedEmailInCloud(email);
      onNotify(`"${email}" তালিকা থেকে সরানো হয়েছে`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "ইমেইল সরানো যায়নি"
      );
    }
  };

  const handleInsertRandomMockData = async () => {
    setMockBusy(true);
    setMockFeedback(null);
    try {
      const res = await insertRandomMockDataInCloud(operator.username);
      const summary = `মক টেস্ট ডাটা যোগ হয়েছে: ${res.productsCount}টি পণ্য, ${res.duesCount}টি বাকি এবং ${res.ledgerCount}টি হিসাব এন্ট্রি।`;
      setMockFeedback(summary);
      onNotify(summary);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : "মক টেস্ট ডাটা যোগ করতে সমস্যা হয়েছে"
      );
    } finally {
      setMockBusy(false);
    }
  };

  const handleFullDataReset = async () => {
    setFullResetBusy(true);
    try {
      await resetAllShopDataInCloud();
      setMockFeedback(null);
      setConfirmPopupStep(0);
      onDataResetSuccess();
      onNotify("দোকানের সমস্ত স্টক, বাকি ও হিসাবের ডাটা সম্পূর্ণভাবে রিসেট (০) হয়েছে");
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "ডাটা রিসেট করতে সমস্যা হয়েছে"
      );
    } finally {
      setFullResetBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#2A121E]/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-[#FFFEFA] w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[#E7D5BC] flex flex-col shadow-xl">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-[#FFFEFA] border-b border-[#E7D5BC] px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#FBF0F4] border border-[#EBC0D0] text-[#8B0D47] flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#6E0A37]">
                অ্যাডমিন প্যানেল
              </h2>
              <p className="text-xs text-[#6B4C5A]">
                লগইন: <strong className="text-[#2A121E]">{operator.username}</strong> · ইউজার আইডি, পাসওয়ার্ড ও অ্যাক্সেস নিয়ন্ত্রণ
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-10 h-10 flex items-center justify-center text-[#6B4C5A] hover:bg-[#FAF2E1] rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {!isFirebaseAdmin && (
            <div className="bg-[#FDF4E2] border border-[#E5C99B] rounded-xl p-3.5 text-xs text-[#6E490A]">
              নিরাপত্তার কারণে ইউজার তৈরি বা পাসওয়ার্ড পরিবর্তনের জন্য ক্লাউডে মালিকের Google অ্যাকাউন্ট ({BOOTSTRAP_OWNER_EMAIL}) সংযুক্ত থাকা প্রয়োজন।
            </div>
          )}

          {/* Section Switcher */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#FAF2E1] border border-[#EFE3CE] rounded-xl">
            <button
              type="button"
              onClick={() => setActiveSection("users")}
              className={`py-2 px-2.5 min-h-[40px] text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeSection === "users"
                  ? "bg-[#FFFEFA] text-[#8B0D47] shadow-xs"
                  : "text-[#6B4C5A] hover:text-[#2A121E]"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>ইউজার ({staffProfiles.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection("create")}
              className={`py-2 px-2.5 min-h-[40px] text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeSection === "create"
                  ? "bg-[#FFFEFA] text-[#8B0D47] shadow-xs"
                  : "text-[#6B4C5A] hover:text-[#2A121E]"
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>নতুন ইউজার</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection("devices")}
              className={`py-2 px-2.5 min-h-[40px] text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeSection === "devices"
                  ? "bg-[#FFFEFA] text-[#8B0D47] shadow-xs"
                  : "text-[#6B4C5A] hover:text-[#2A121E]"
              }`}
            >
              <MailPlus className="w-3.5 h-3.5" />
              <span>ডিভাইস অ্যাক্সেস</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveSection("reset");
                setConfirmPopupStep(0);
              }}
              className={`py-2 px-2.5 min-h-[40px] text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeSection === "reset"
                  ? "bg-[#FFFEFA] text-[#8B0D47] shadow-xs"
                  : "text-[#6B4C5A] hover:text-[#8B0D47]"
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>টেস্ট ও রিসেট</span>
            </button>
          </div>

          {/* Section 1: Users & Forgot Password Reset */}
          {activeSection === "users" && (
            <div className="space-y-3">
              {staffProfiles.length === 0 ? (
                <div className="border border-[#E7D5BC] rounded-xl p-6 text-center space-y-2">
                  <p className="text-sm font-medium text-[#2A121E]">
                    কোনো সংরক্ষিত ইউজার তালিকা নেই
                  </p>
                  <p className="text-xs text-[#6B4C5A]">
                    &ldquo;নতুন ইউজার&rdquo; ট্যাব থেকে কর্মচারী বা অ্যাডমিন আইডি তৈরি করুন।
                  </p>
                </div>
              ) : (
                <div className="border border-[#E7D5BC] rounded-xl divide-y divide-[#EFE3CE]">
                  {staffProfiles.map((profile) => {
                    const isSelf = profile.username === operator.username;
                    const isResetting =
                      resetTargetUsername === profile.username;

                    return (
                      <div key={profile.username} className="p-4 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-semibold text-[#2A121E]">
                                {profile.displayName}
                              </p>
                              <span className="text-xs font-mono-num text-[#6B4C5A]">
                                ({profile.username})
                              </span>
                            </div>
                            <p className="text-xs text-[#6B4C5A] mt-0.5">
                              {profile.role === "admin"
                                ? "অ্যাডমিন"
                                : "কর্মচারী"}{" "}
                              ·{" "}
                              <span
                                className={
                                  profile.isActive
                                    ? "text-emerald-700 font-medium"
                                    : "text-[#9E1151] font-medium"
                                }
                              >
                                {profile.isActive ? "সক্রিয়" : "নিষ্ক্রিয়"}
                              </span>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={!isFirebaseAdmin}
                              onClick={() => {
                                setResetTargetUsername(
                                  isResetting ? null : profile.username
                                );
                                setResetPasswordValue("");
                              }}
                              className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] text-xs font-medium text-[#8B0D47] bg-[#FBF0F4] hover:bg-[#F7DCE6] border border-[#EBC0D0] disabled:opacity-40 rounded-lg whitespace-nowrap cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>পাসওয়ার্ড পরিবর্তন</span>
                            </button>

                            {!isSelf && (
                              <>
                                <button
                                  type="button"
                                  disabled={!isFirebaseAdmin}
                                  onClick={() => handleToggleActive(profile)}
                                  className="px-3 py-2 min-h-[38px] text-xs font-medium text-[#5A2D41] bg-[#FAF2E1] hover:bg-[#F3E5C8] border border-[#E5C99B] disabled:opacity-40 rounded-lg whitespace-nowrap cursor-pointer"
                                >
                                  {profile.isActive ? "নিষ্ক্রিয় করুন" : "সক্রিয় করুন"}
                                </button>

                                {confirmDeleteUsername === profile.username ? (
                                  <button
                                    type="button"
                                    disabled={!isFirebaseAdmin}
                                    onClick={() =>
                                      handleDeleteUser(profile.username)
                                    }
                                    className="px-3 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#8B0D47] hover:bg-[#6E0A37] rounded-lg whitespace-nowrap cursor-pointer"
                                  >
                                    মুছুন?
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!isFirebaseAdmin}
                                    onClick={() =>
                                      setConfirmDeleteUsername(profile.username)
                                    }
                                    aria-label="ইউজার মুছুন"
                                    className="w-9 h-9 flex items-center justify-center text-[#8D6E7B] hover:text-[#8B0D47] hover:bg-[#FBF0F4] disabled:opacity-40 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>

                        {isResetting && (
                          <form
                            onSubmit={handleResetPassword}
                            className="pt-3 border-t border-[#EFE3CE] flex flex-col sm:flex-row gap-2"
                          >
                            <div className="relative flex-1">
                              <input
                                type={showResetPassword ? "text" : "password"}
                                required
                                minLength={4}
                                value={resetPasswordValue}
                                onChange={(e) =>
                                  setResetPasswordValue(e.target.value)
                                }
                                placeholder="নতুন পাসওয়ার্ড লিখুন (কমপক্ষে ৪ অক্ষর)"
                                className="w-full pl-3.5 pr-10 py-2 min-h-[42px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setShowResetPassword((p) => !p)
                                }
                                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[#6B4C5A] cursor-pointer"
                              >
                                {showResetPassword ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            </div>

                            <div className="flex gap-2">
                              <button
                                type="submit"
                                disabled={resetBusy}
                                className="px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#A31253] hover:brightness-110 disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
                              >
                                {resetBusy ? "সেভ হচ্ছে..." : "পাসওয়ার্ড সেভ করুন"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setResetTargetUsername(null)}
                                className="px-3 py-2 min-h-[42px] text-xs font-medium text-[#6B4C5A] hover:bg-[#FAF2E1] rounded-lg cursor-pointer"
                              >
                                বাতিল
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Section 2: Create New User */}
          {activeSection === "create" && (
            <form onSubmit={handleCreateUser} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                    নতুন ইউজার আইডি * (ইংরেজিতে)
                  </label>
                  <input
                    type="text"
                    required
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="যেমন: rahul বা rima_01"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                    ইউজারের নাম (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={newDisplayName}
                    onChange={(e) => setNewDisplayName(e.target.value)}
                    placeholder="যেমন: Rahul Das"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                    পাসওয়ার্ড *
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? "text" : "password"}
                      required
                      minLength={4}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="কমপক্ষে ৪ অক্ষর"
                      className="w-full pl-3.5 pr-10 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((p) => !p)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[#6B4C5A] cursor-pointer"
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5A2D41] mb-1.5">
                    ভূমিকা (Role)
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as StaffRole)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                  >
                    <option value="staff">কর্মচারী (Staff)</option>
                    <option value="admin">অ্যাডমিন (Admin)</option>
                  </select>
                </div>
              </div>

              {createError && (
                <p className="text-xs text-[#9E1151] bg-[#FBF0F4] border border-[#EBC0D0] rounded-lg px-3 py-2">
                  {createError}
                </p>
              )}

              <button
                type="submit"
                disabled={createBusy || !isFirebaseAdmin}
                className="w-full py-3 min-h-[46px] text-sm font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#A31253] hover:brightness-110 disabled:opacity-50 rounded-xl cursor-pointer"
              >
                {createBusy ? "তৈরি হচ্ছে..." : "ইউজার আইডি ও পাসওয়ার্ড তৈরি করুন"}
              </button>
            </form>
          )}

          {/* Section 3: Authorized Google Emails for Multi-Device Cloud Access */}
          {activeSection === "devices" && (
            <div className="space-y-4">
              <div className="bg-[#FAF2E1] border border-[#E7D5BC] rounded-xl p-3.5 text-xs text-[#5A2D41] leading-relaxed">
                অন্য কোনো ফোন বা কম্পিউটার থেকে অন্য ইউজাররা লগইন করতে চাইলে প্রথমে তাদের Google ইমেইল এখানে যোগ করুন। এরপর তারা ওই ডিভাইস থেকে Google সংযুক্ত করে তাদের নিজস্ব ইউজার আইডি ও পাসওয়ার্ড দিয়ে প্রবেশ করতে পারবে এবং সমস্ত বিক্রি ও স্টক রিয়েল-টাইমে সিঙ্ক হবে।
              </div>

              <form
                onSubmit={handleAddAllowedEmail}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="email"
                  required
                  value={newAllowedEmail}
                  onChange={(e) => setNewAllowedEmail(e.target.value)}
                  placeholder="কর্মচারীর Google ইমেইল (যেমন: staff@gmail.com)"
                  className="flex-1 px-3.5 py-2.5 min-h-[44px] text-sm bg-[#FCF8EE] border border-[#DFC7A4] rounded-lg text-[#2A121E] focus:outline-none focus:border-[#8B0D47]"
                />
                <button
                  type="submit"
                  disabled={emailBusy || !isFirebaseAdmin}
                  className="px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#A31253] hover:brightness-110 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  {emailBusy ? "যোগ হচ্ছে..." : "ইমেইল অনুমোদন করুন"}
                </button>
              </form>

              {emailError && (
                <p className="text-xs text-[#9E1151] bg-[#FBF0F4] border border-[#EBC0D0] rounded-lg px-3 py-2">
                  {emailError}
                </p>
              )}

              <div className="border border-[#E7D5BC] rounded-xl divide-y divide-[#EFE3CE]">
                {BOOTSTRAP_OWNER_EMAILS.map((ownerEmail) => (
                  <div
                    key={ownerEmail}
                    className="px-4 py-3 flex items-center justify-between gap-3 bg-[#FAF2E1]/70"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#2A121E]">
                        {ownerEmail}
                      </p>
                      <p className="text-xs text-[#6B4C5A]">
                        দোকানের প্রধান মালিক (সর্বদা অনুমোদিত)
                      </p>
                    </div>
                  </div>
                ))}

                {allowedEmails.length === 0 ? (
                  <p className="px-4 py-5 text-xs text-[#6B4C5A] text-center">
                    অতিরিক্ত কোনো কর্মচারী Google ইমেইল এখনও যোগ করা হয়নি।
                  </p>
                ) : (
                  allowedEmails.map((rec) => (
                    <div
                      key={rec.email}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#2A121E] truncate">
                          {rec.email}
                        </p>
                        <p className="text-xs text-[#6B4C5A]">
                          অনুমোদিত কর্মচারী ডিভাইস · যোগ করেছেন ({rec.addedBy})
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!isFirebaseAdmin}
                        onClick={() => handleRemoveAllowedEmail(rec.email)}
                        aria-label="ইমেইল সরান"
                        className="w-9 h-9 flex items-center justify-center text-[#8D6E7B] hover:text-[#8B0D47] hover:bg-[#FBF0F4] disabled:opacity-40 rounded-lg cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Section 4: Mock Test Data & Full Data Reset */}
          {activeSection === "reset" && (
            <div className="space-y-4">
              {/* Mock Test Data Put Option (temporary testing tool) */}
              <div className="bg-[#FDF7EA] border border-[#E5C99B] rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-[#6E0A37] font-semibold text-sm">
                  <Dices className="w-4 h-4 text-[#8B0D47] shrink-0" />
                  <span>মক টেস্ট: র‍্যান্ডম ডাটা পুট করুন</span>
                </div>
                <p className="text-xs text-[#5A2D41] leading-relaxed">
                  অ্যাপের সমস্ত ফিচার পরীক্ষা করার জন্য দোকানে এলোমেলো পণ্য (কম স্টক ও মেয়াদ-উত্তীর্ণ/কাছাকাছি মেয়াদের পণ্যসহ), কাস্টমার বাকি খাতা এবং হিসাব খাতার লেনদেন যুক্ত হবে।
                </p>

                {mockFeedback && (
                  <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                    {mockFeedback}
                  </p>
                )}

                <button
                  type="button"
                  disabled={!isFirebaseAdmin || mockBusy || fullResetBusy}
                  onClick={handleInsertRandomMockData}
                  className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#7A0C3E] to-[#A31253] hover:brightness-110 disabled:opacity-45 rounded-xl inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap cursor-pointer"
                >
                  <Dices className="w-4 h-4" />
                  <span>
                    {mockBusy
                      ? "র‍্যান্ডম ডাটা যোগ হচ্ছে..."
                      : "র‍্যান্ডম মক ডাটা পুট করুন"}
                  </span>
                </button>
              </div>

              {/* Full Data Reset Option */}
              <div className="bg-[#FBF0F4] border border-[#EBC0D0] rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-[#8B0D47] font-semibold text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>সমস্ত ডাটা রিসেট (সব জিরো করুন)</span>
                </div>
                <p className="text-xs text-[#5A2D41] leading-relaxed">
                  এতে ক্লাউড থেকে দোকানের সমস্ত{" "}
                  <strong>পণ্য, স্টক, কাস্টমার বাকি খাতা, হিসাব খাতা এবং কাস্টম ক্যাটাগরি</strong>{" "}
                  স্থায়ীভাবে মুছে যাবে ও সমস্ত হিসাব শূন্য (₹0) হয়ে যাবে।
                </p>
                <p className="text-xs text-[#6B4C5A]">
                  অ্যাডমিন ও কর্মচারীদের ইউজার আইডি, পাসওয়ার্ড এবং অনুমোদিত ডিভাইস তালিকা অক্ষুণ্ণ থাকবে।
                </p>

                <button
                  type="button"
                  disabled={!isFirebaseAdmin || fullResetBusy || mockBusy}
                  onClick={() => setConfirmPopupStep(1)}
                  className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-[#8B0D47] hover:bg-[#6E0A37] disabled:opacity-45 rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>সমস্ত ডাটা রিসেট করুন (সব ০)</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Double Confirmation Popup Modal */}
      {confirmPopupStep > 0 && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#2A121E]/60 backdrop-blur-xs p-4"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFEFA] w-full max-w-sm rounded-2xl border border-[#E7D5BC] p-5 space-y-4 shadow-xl">
            <div className="flex items-center gap-2.5 text-[#8B0D47]">
              <div className="w-10 h-10 rounded-xl bg-[#FBF0F4] border border-[#EBC0D0] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#2A121E]">
                  {confirmPopupStep === 1
                    ? "আপনি কি নিশ্চিত?"
                    : "চূড়ান্ত নিশ্চিতকরণ (২য় ধাপ)"}
                </h3>
                <p className="text-[11px] font-medium text-[#9E1151]">
                  ধাপ {confirmPopupStep} / ২
                </p>
              </div>
            </div>

            <p className="text-sm text-[#5A2D41] leading-relaxed">
              {confirmPopupStep === 1
                ? "আপনি কি সত্যিই দোকানের সমস্ত পণ্য, স্টক, কাস্টমার বাকি ও হিসাব খাতা রিসেট করতে চান?"
                : "সতর্কতা: একবার মুছে ফেললে সমস্ত ডাটা স্থায়ীভাবে ডিলিট হয়ে যাবে এবং আর ফিরিয়ে আনা যাবে না। আপনি কি নিশ্চিতভাবে সব রিসেট করবেন?"}
            </p>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={fullResetBusy}
                onClick={() => setConfirmPopupStep(0)}
                className="flex-1 py-2.5 px-3 min-h-[44px] text-sm font-medium text-[#5A2D41] bg-[#FAF2E1] hover:bg-[#F3E5C8] disabled:opacity-50 rounded-xl cursor-pointer"
              >
                না, বাতিল
              </button>

              {confirmPopupStep === 1 ? (
                <button
                  type="button"
                  onClick={() => setConfirmPopupStep(2)}
                  className="flex-1 py-2.5 px-3 min-h-[44px] text-sm font-semibold text-white bg-[#8B0D47] hover:bg-[#6E0A37] rounded-xl cursor-pointer"
                >
                  হ্যাঁ, আমি সিওর
                </button>
              ) : (
                <button
                  type="button"
                  disabled={fullResetBusy}
                  onClick={handleFullDataReset}
                  className="flex-1 py-2.5 px-3 min-h-[44px] text-sm font-semibold text-white bg-[#6E0A37] hover:bg-[#57072B] disabled:opacity-60 rounded-xl cursor-pointer"
                >
                  {fullResetBusy ? "মুছে ফেলা হচ্ছে..." : "হ্যাঁ, সব মুছে দিন"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
