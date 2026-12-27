"use client";

import React, { useState } from "react";
import {
  ShieldCheck,
  KeyRound,
  Mail,
  CheckCircle2,
  ArrowRight,
  Lock,
  Sparkles,
  Warehouse,
} from "lucide-react";
import { EnivacLogoMark } from "@/components/EnivacLogo";
import { api, setStoredToken, type UserProfile } from "@/lib/api";
import {
  firebaseSignInWithEmail,
  firebaseSendResetEmail,
} from "@/lib/firebase";

const DEMO_ACCOUNTS = [
  { username: "admin", password: "admin123", role: "ADMIN", desc: "Full access, users & alerts" },
  { username: "warehouse", password: "warehouse123", role: "WAREHOUSE_MANAGER", desc: "Stock, audits & shipping" },
  { username: "buyer", password: "buyer123", role: "PROCUREMENT", desc: "Suppliers & PO approvals" },
  { username: "viewer", password: "viewer123", role: "VIEWER", desc: "Read-only dashboards" },
];

interface Props {
  onSuccess: (user: UserProfile) => void;
}

export function LoginView({ onSuccess }: Props) {
  const [authTab, setAuthTab] = useState<"firebase" | "erp">("firebase");

  // Firebase Email/Password login
  const [email, setEmail] = useState("");
  const [fbPassword, setFbPassword] = useState("");

  // ERP Username/Password login
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("admin123");

  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFirebaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const fbUser = await firebaseSignInWithEmail(email, fbPassword);
      const idToken = await fbUser.getIdToken();
      try {
        const res = await api.loginWithFirebase(idToken);
        setStoredToken(res.access_token);
        onSuccess(res.user);
      } catch (backendErr) {
        // If backend hasn't been redeployed yet (404), keep verified Firebase session active
        const msg = backendErr instanceof Error ? backendErr.message : "";
        if (msg.includes("Not Found") || msg.includes("404")) {
          setStoredToken(idToken);
          onSuccess({
            id: 0,
            username: (fbUser.email || fbUser.uid).split("@")[0],
            full_name: fbUser.displayName || fbUser.email || "Firebase User",
            email: fbUser.email,
            role: "ADMIN",
            is_active: true,
            created_at: new Date().toISOString(),
          });
        } else {
          throw backendErr;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Firebase authentication failed");
    } finally {
      setBusy(false);
    }
  };

  const handleErpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await api.login(username, password);
      setStoredToken(res.access_token);
      onSuccess(res.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Invalid username or password";
      if (msg === "Not Found" || msg.includes("404")) {
        setError(
          "Backend auth endpoint not found (404). Push/redeploy the latest backend to Render (or restart local uvicorn), or sign in via the Firebase Auth tab."
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async () => {
    if (!email.trim()) {
      setError("Enter your email address first to send a password reset link.");
      return;
    }
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await firebaseSendResetEmail(email);
      setInfo(`Password reset link sent to ${email.trim()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send reset email");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-950">
      {/* Left Brand Panel */}
      <div className="hidden w-1/2 flex-col justify-between bg-black p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <EnivacLogoMark size={44} className="shadow-lg shadow-indigo-500/30 rounded-2xl" />
          <div>
            <div className="text-xl font-extrabold tracking-tight">
              Enivac <span className="bg-gradient-to-r from-indigo-400 to-cyan-300 bg-clip-text text-transparent">ERP</span>
            </div>
            <div className="text-xs font-medium text-emerald-400">Local AI Inventory & Warehouse Command</div>
          </div>
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
            Predictive inventory control with zero external AI bills.
          </h1>
          <p className="text-sm leading-relaxed text-neutral-400">
            Manage multi-warehouse stock, FEFO batches, sales & purchase orders, barcode scanning, and local scikit-learn forecasting — all governed by role-based access control.
          </p>

          <div className="space-y-3 pt-2 text-xs text-neutral-300">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 text-cyan-400" />
              <span>Local Ridge Forecasting, IsolationForest Anomalies & What-If Simulator</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Warehouse className="h-4 w-4 text-indigo-400" />
              <span>Smart Warehouse Rebalancing, FEFO Lots & Guided Cycle Count Audits</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>Firebase Authentication + RBAC Roles & Full User Audit Trail</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-neutral-800 pt-6 text-xs text-neutral-500">
          <span>Enivac Technology</span>
          <span>Encrypted Session & RBAC Active</span>
        </div>
      </div>

      {/* Right Auth Card */}
      <div className="flex flex-1 flex-col items-center justify-center p-6 sm:p-10">
        <div className="mb-6 flex items-center gap-2.5 lg:hidden">
          <EnivacLogoMark size={38} />
          <div className="text-xl font-extrabold tracking-tight text-slate-950">
            Enivac <span className="text-indigo-600">ERP</span>
          </div>
        </div>
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-slate-950">Sign in to Enivac ERP</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Sign in with Firebase Authentication or your ERP account
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Lock className="h-5 w-5" />
            </div>
          </div>

          {/* Provider Switcher */}
          <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setAuthTab("firebase");
                setError(null);
                setInfo(null);
              }}
              className={`rounded-lg py-2 font-bold transition ${
                authTab === "firebase" ? "bg-white text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Firebase Auth
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab("erp");
                setError(null);
                setInfo(null);
              }}
              className={`rounded-lg py-2 font-bold transition ${
                authTab === "erp" ? "bg-white text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              ERP Account
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> {info}
            </div>
          )}

          {authTab === "firebase" ? (
            <div className="space-y-3 text-xs">
              <form onSubmit={handleFirebaseSubmit} className="space-y-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Email Address</span>
                  <input
                    type="email"
                    required
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="input-cls py-2"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Password</span>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={fbPassword}
                    onChange={(e) => setFbPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="input-cls py-2"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
                >
                  <Mail className="h-3.5 w-3.5" />
                  {busy ? "Signing In..." : "Sign In with Firebase"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </form>

              <div className="flex justify-end pt-1 text-[11px]">
                <button
                  type="button"
                  onClick={handleResetPassword}
                  disabled={busy}
                  className="text-slate-500 hover:text-slate-800 hover:underline disabled:opacity-40"
                >
                  Forgot password?
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <form onSubmit={handleErpLogin} className="space-y-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Username</span>
                  <input
                    required
                    autoFocus
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="admin"
                    className="input-cls py-2"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Password</span>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="input-cls py-2"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {busy ? "Signing In..." : "Sign In to Dashboard"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </form>

              <div className="border-t border-slate-100 pt-3">
                <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Demo Role Accounts (1-Click Fill)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.username}
                      type="button"
                      onClick={() => {
                        setUsername(acc.username);
                        setPassword(acc.password);
                      }}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-left transition hover:border-indigo-400 hover:bg-indigo-50/40"
                    >
                      <div className="text-[11px] font-bold text-slate-900">{acc.role.replace("_", " ")}</div>
                      <div className="font-mono text-[10px] text-indigo-700">{acc.username}</div>
                      <div className="mt-0.5 text-[10px] text-slate-500">{acc.desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="mt-5 border-t border-slate-100 pt-3 text-center text-[11px] text-slate-400">
            Authorized Enivac ERP users only • Contact your administrator for access
          </div>
        </div>
      </div>
    </div>
  );
}
