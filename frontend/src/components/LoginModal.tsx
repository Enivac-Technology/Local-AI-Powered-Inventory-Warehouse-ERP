"use client";

import React, { useState } from "react";
import { X, ShieldCheck, KeyRound, Mail, UserPlus, LogOut, AlertCircle } from "lucide-react";
import { api, setStoredToken, type UserProfile } from "@/lib/api";
import {
  isFirebaseConfigured,
  firebaseSignInWithEmail,
  firebaseSignUpWithEmail,
  firebaseSendResetEmail,
  firebaseSignOut,
} from "@/lib/firebase";

interface Props {
  currentUser: UserProfile | null;
  onClose: () => void;
  onAuthenticated: (user: UserProfile | null) => void;
}

const DEMO_ACCOUNTS = [
  { username: "admin", password: "admin123", role: "ADMIN", desc: "Full access, users & alert rules" },
  { username: "warehouse", password: "warehouse123", role: "WAREHOUSE_MANAGER", desc: "Stock moves, audits, lots & shipping" },
  { username: "buyer", password: "buyer123", role: "PROCUREMENT", desc: "Suppliers, POs & approvals" },
  { username: "viewer", password: "viewer123", role: "VIEWER", desc: "Read-only dashboards & reports" },
];

export function LoginModal({ currentUser, onClose, onAuthenticated }: Props) {
  const [authTab, setAuthTab] = useState<"firebase" | "local">(isFirebaseConfigured ? "firebase" : "firebase");
  const [fbMode, setFbMode] = useState<"signin" | "signup">("signin");

  // Firebase Email/Password form
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [fbPassword, setFbPassword] = useState("");

  // Local RBAC fallback form
  const [username, setUsername] = useState("admin");
  const [localPassword, setLocalPassword] = useState("admin123");

  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const exchangeAndFinish = async (idToken: string) => {
    const res = await api.loginWithFirebase(idToken);
    setStoredToken(res.access_token);
    onAuthenticated(res.user);
    onClose();
  };

  const handleFirebaseEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const fbUser =
        fbMode === "signup"
          ? await firebaseSignUpWithEmail(email, fbPassword, fullName)
          : await firebaseSignInWithEmail(email, fbPassword);
      const idToken = await fbUser.getIdToken(true);
      await exchangeAndFinish(idToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Firebase authentication failed");
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async () => {
    if (!email.trim()) {
      setError("Enter your email address first to receive a password reset link.");
      return;
    }
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await firebaseSendResetEmail(email);
      setInfo(`Password reset email sent to ${email.trim()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset email");
    } finally {
      setBusy(false);
    }
  };

  const handleLocalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.login(username, localPassword);
      setStoredToken(res.access_token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    await firebaseSignOut().catch(() => {});
    setStoredToken(null);
    onAuthenticated(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-950 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">Enivac ERP Authentication</h3>
              <p className="text-[11px] text-slate-500">Firebase Auth synced with RBAC roles & Audit Trail</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        {currentUser && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs">
            <span>
              Signed in as <strong>{currentUser.full_name || currentUser.username}</strong> ({currentUser.role})
            </span>
            <button
              onClick={handleSignOut}
              className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:underline"
            >
              <LogOut className="h-3 w-3" /> Sign Out
            </button>
          </div>
        )}

        {/* Auth Provider Switcher */}
        <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setAuthTab("firebase");
              setError(null);
            }}
            className={`rounded-lg py-1.5 font-bold transition ${
              authTab === "firebase" ? "bg-white text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Firebase Auth
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthTab("local");
              setError(null);
            }}
            className={`rounded-lg py-1.5 font-bold transition ${
              authTab === "local" ? "bg-white text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Local Demo Roles
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
        {info && (
          <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            {info}
          </div>
        )}

        {authTab === "firebase" ? (
          <div className="space-y-3 text-xs">
            {!isFirebaseConfigured && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" /> Firebase Web Config Needed
                </div>
                <p className="mt-1">
                  Add <code className="font-mono font-semibold">NEXT_PUBLIC_FIREBASE_API_KEY</code> and{" "}
                  <code className="font-mono font-semibold">NEXT_PUBLIC_FIREBASE_APP_ID</code> to{" "}
                  <code className="font-mono">frontend/.env.local</code> (and{" "}
                  <code className="font-mono font-semibold">FIREBASE_WEB_API_KEY</code> to{" "}
                  <code className="font-mono">backend/.env</code>) from Firebase Console → Project Settings.
                </p>
              </div>
            )}

            <form onSubmit={handleFirebaseEmailSubmit} className="space-y-2.5">
              {fbMode === "signup" && (
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Full Name</span>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="input-cls"
                  />
                </label>
              )}
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Email Address</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="input-cls"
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
                  placeholder="Minimum 6 characters"
                  className="input-cls"
                />
              </label>
              <button
                type="submit"
                disabled={busy || !isFirebaseConfigured}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {fbMode === "signup" ? <UserPlus className="h-3.5 w-3.5" /> : <Mail className="h-3.5 w-3.5" />}
                {busy
                  ? "Authenticating..."
                  : fbMode === "signup"
                  ? "Create Firebase Account"
                  : "Sign In with Email"}
              </button>
            </form>

            <div className="flex items-center justify-between pt-1 text-[11px]">
              <button
                type="button"
                onClick={() => setFbMode(fbMode === "signin" ? "signup" : "signin")}
                className="font-semibold text-indigo-600 hover:underline"
              >
                {fbMode === "signin" ? "Need an account? Sign up" : "Already have an account? Sign in"}
              </button>
              {fbMode === "signin" && (
                <button
                  type="button"
                  onClick={handleResetPassword}
                  disabled={!isFirebaseConfigured}
                  className="text-slate-500 hover:text-slate-800 hover:underline disabled:opacity-40"
                >
                  Forgot password?
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-xs">
            <form onSubmit={handleLocalSubmit} className="space-y-2.5">
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Username</span>
                <input required value={username} onChange={(e) => setUsername(e.target.value)} className="input-cls" />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Password</span>
                <input
                  type="password"
                  required
                  value={localPassword}
                  onChange={(e) => setLocalPassword(e.target.value)}
                  className="input-cls"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {busy ? "Signing In..." : "Sign In (Local Demo)"}
              </button>
            </form>
            <div className="grid grid-cols-2 gap-2 pt-1">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.username}
                  type="button"
                  onClick={() => {
                    setUsername(acc.username);
                    setLocalPassword(acc.password);
                  }}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-left text-[11px] transition hover:border-indigo-400 hover:bg-indigo-50/40"
                >
                  <div className="font-bold text-slate-900">{acc.role.replace("_", " ")}</div>
                  <div className="font-mono text-[10px] text-indigo-700">{acc.username}</div>
                  <div className="mt-0.5 text-[10px] text-slate-500">{acc.desc}</div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
