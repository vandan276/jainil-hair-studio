import React, { useState } from "react";
import { KeyRound, Lock, Eye, EyeOff, ShieldCheck, AlertCircle, CheckCircle2, Shield, Info } from "lucide-react";
import api, { formatApiError } from "@/lib/api";
import { toast } from "sonner";

export default function SuperAdminPasswordPanel({ user }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const getStrength = (pwd) => {
    if (!pwd) return { score: 0, label: "", color: "bg-gray-200", textColor: "text-gray-400" };
    let score = 0;
    if (pwd.length >= 6) score += 1;
    if (pwd.length >= 10) score += 1;
    if (/[A-Z]/.test(pwd)) score += 1;
    if (/[0-9]/.test(pwd)) score += 1;
    if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

    if (score <= 2) return { score: 1, label: "Weak", color: "bg-rose-500", textColor: "text-rose-600" };
    if (score <= 3) return { score: 2, label: "Fair", color: "bg-amber-500", textColor: "text-amber-600" };
    if (score === 4) return { score: 3, label: "Good", color: "bg-emerald-500", textColor: "text-emerald-600" };
    return { score: 4, label: "Strong", color: "bg-[#0F5A3B]", textColor: "text-[#0F5A3B]" };
  };

  const strength = getStrength(newPassword);
  const isMatch = confirmPassword.length > 0 && newPassword === confirmPassword;
  const isMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (!currentPassword) {
      setErrorMsg("Please enter your current Super Admin password.");
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      setErrorMsg("New password must be at least 6 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("New password and confirm password do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setErrorMsg("New password must be different from current password.");
      return;
    }

    setLoading(true);
    try {
      const payload = {
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
        target_email: user?.email || "superadmin@jainil.com"
      };

      const res = await api.post("/admin/change-superadmin-password", payload);
      const msg = res.data?.message || "Super Admin password changed successfully!";
      setSuccessMsg(msg);
      toast.success(msg);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      const msg = formatApiError(err);
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 text-left animate-fade-in" data-testid="superadmin-password-panel">
      {/* Top Banner Card */}
      <div className="bg-gradient-to-r from-[#FAFDFB] via-white to-[#F2F7F4] p-6 sm:p-8 rounded-3xl border border-[#E0EBE5] shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#0F5A3B] text-white flex items-center justify-center shadow-lg shadow-[#0F5A3B]/20">
              <KeyRound size={26} />
            </div>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#0F5A3B]/10 text-[#0F5A3B] border border-[#0F5A3B]/20">
                  Master Security
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  <ShieldCheck size={11} /> Root Privileges
                </span>
              </div>
              <h2 className="font-serif text-2xl font-bold text-gray-900">
                Super Admin Password & Security
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Manage the root authentication credentials for the Jainil Hair Studio management platform.
              </p>
            </div>
          </div>

          <div className="bg-white/80 backdrop-blur-xs border border-gray-200 p-3 rounded-2xl sm:text-right shrink-0">
            <div className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Logged In As</div>
            <div className="text-xs font-semibold text-gray-900 mt-0.5">{user?.email || "superadmin@jainil.com"}</div>
            <div className="text-[10px] text-emerald-600 font-medium mt-0.5">Super Admin Role Active</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left Column: Form */}
        <div className="md:col-span-2 bg-white rounded-3xl border border-gray-200 p-6 sm:p-8 shadow-xs">
          <h3 className="font-serif text-lg font-bold text-gray-900 mb-1 flex items-center gap-2">
            <Lock size={18} className="text-[#0F5A3B]" /> Update Password
          </h3>
          <p className="text-xs text-gray-500 mb-6">
            Enter your current password followed by your chosen new password.
          </p>

          <form onSubmit={handleSubmit} className="space-y-5">
            {errorMsg && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
                <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Current Password */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Current Password <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                  <Lock size={15} />
                </div>
                <input
                  type={showCurrent ? "text" : "password"}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current superadmin password"
                  className="w-full pl-9 pr-10 py-2.5 bg-gray-50/50 hover:bg-gray-50 focus:bg-white border border-gray-200 focus:border-[#0F5A3B] rounded-xl text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0F5A3B]/10 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent(!showCurrent)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-700"
                  tabIndex={-1}
                >
                  {showCurrent ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {/* New Password */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-gray-700">
                  New Password <span className="text-rose-500">*</span>
                </label>
                {newPassword && (
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${strength.textColor}`}>
                    {strength.label}
                  </span>
                )}
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                  <Lock size={15} />
                </div>
                <input
                  type={showNew ? "text" : "password"}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new strong password"
                  className="w-full pl-9 pr-10 py-2.5 bg-gray-50/50 hover:bg-gray-50 focus:bg-white border border-gray-200 focus:border-[#0F5A3B] rounded-xl text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0F5A3B]/10 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowNew(!showNew)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-700"
                  tabIndex={-1}
                >
                  {showNew ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>

              {newPassword && (
                <div className="mt-1.5 flex gap-1">
                  {[1, 2, 3, 4].map((step) => (
                    <div
                      key={step}
                      className={`h-1 flex-1 rounded-full transition-all duration-300 ${
                        strength.score >= step ? strength.color : "bg-gray-200"
                      }`}
                    />
                  ))}
                </div>
              )}
              <p className="text-[10px] text-gray-400 mt-1">
                Must be at least 6 characters long. Combining numbers and special characters is recommended.
              </p>
            </div>

            {/* Confirm Password */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-gray-700">
                  Confirm New Password <span className="text-rose-500">*</span>
                </label>
                {isMatch && (
                  <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-600">
                    <CheckCircle2 size={11} /> Passwords match
                  </span>
                )}
                {isMismatch && (
                  <span className="text-[10px] font-bold text-rose-500">
                    Passwords do not match
                  </span>
                )}
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                  <Lock size={15} />
                </div>
                <input
                  type={showConfirm ? "text" : "password"}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className={`w-full pl-9 pr-10 py-2.5 bg-gray-50/50 hover:bg-gray-50 focus:bg-white border rounded-xl text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 transition-all ${
                    isMismatch
                      ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/10"
                      : isMatch
                      ? "border-emerald-300 focus:border-emerald-500 focus:ring-emerald-500/10"
                      : "border-gray-200 focus:border-[#0F5A3B] focus:ring-[#0F5A3B]/10"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(!showConfirm)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-700"
                  tabIndex={-1}
                >
                  {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={loading || (confirmPassword.length > 0 && newPassword !== confirmPassword)}
                className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-2.5 rounded-xl bg-[#0F5A3B] hover:bg-[#0A3D27] text-white text-xs font-semibold shadow-md shadow-[#0F5A3B]/20 hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Updating Password...</span>
                  </>
                ) : (
                  <>
                    <KeyRound size={14} />
                    <span>Save New Password</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Security Guidelines */}
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-gray-200 p-6 shadow-xs">
            <h4 className="font-serif text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
              <Shield size={16} className="text-[#0F5A3B]" /> Security Guidelines
            </h4>
            <ul className="space-y-2.5 text-xs text-gray-600">
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0F5A3B] shrink-0 mt-1.5" />
                <span>The Super Admin account has global visibility over financial statements, payroll, branches, and client databases.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0F5A3B] shrink-0 mt-1.5" />
                <span>Avoid reusing personal passwords or passwords shared with branch staff.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0F5A3B] shrink-0 mt-1.5" />
                <span>Change this master password periodically or whenever a device change occurs.</span>
              </li>
            </ul>
          </div>

          <div className="bg-[#FAFDFB] rounded-3xl border border-[#D8E6DF] p-6 text-xs text-gray-600">
            <div className="flex items-center gap-2 text-[#0F5A3B] font-bold mb-1.5">
              <Info size={15} />
              <span>Multi-Branch Authorization</span>
            </div>
            <p className="leading-relaxed text-[11px] text-gray-500">
              This password change takes effect immediately across all branches (Sama Savli, Sevasi, and future branches). Logged-in branch staff accounts will remain unaffected.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
