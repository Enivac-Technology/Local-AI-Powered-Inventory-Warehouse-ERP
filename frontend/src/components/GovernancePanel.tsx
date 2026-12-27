"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  ShieldCheck,
  History,
  Users,
  BellRing,
  Plus,
  Send,
  Save,
  X,
  Globe,
} from "lucide-react";
import {
  api,
  type UserProfile,
  type UserRole,
  type AuditLogEntry,
  type AlertConfig,
  type BusinessSettings,
} from "@/lib/api";

interface Props {
  currentUser: UserProfile | null;
  onNotify: (msg: string) => void;
}

export function GovernancePanel({ currentUser, onNotify }: Props) {
  const [subTab, setSubTab] = useState<"audit" | "users" | "alerts" | "settings">("audit");
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [actionFilter, setActionFilter] = useState("ALL");
  const [userFilter, setUserFilter] = useState("");
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [alertCfg, setAlertCfg] = useState<AlertConfig | null>(null);
  const [bizSettings, setBizSettings] = useState<BusinessSettings | null>(null);
  const [dispatching, setDispatching] = useState(false);

  const [showAddUser, setShowAddUser] = useState(false);
  const [userFormError, setUserFormError] = useState<string | null>(null);
  const [creatingUser, setCreatingUser] = useState(false);
  const [newUser, setNewUser] = useState<{
    username: string;
    full_name: string;
    email: string;
    role: UserRole;
    password: string;
  }>({
    username: "",
    full_name: "",
    email: "",
    role: "WAREHOUSE_MANAGER",
    password: "",
  });

  const loadAll = useCallback(async () => {
    try {
      const [logs, uList, cfg, biz] = await Promise.all([
        api.getAuditLogs(actionFilter, userFilter || undefined, 100),
        api.getUsers(),
        api.getAlertConfig(),
        api.getSettings(),
      ]);
      setAuditLogs(logs);
      setUsers(uList);
      setAlertCfg(cfg);
      setBizSettings(biz);
    } catch {
      // handled gracefully
    }
  }, [actionFilter, userFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFormError(null);
    setCreatingUser(true);
    try {
      await api.createUser({
        username: newUser.username.trim(),
        full_name: newUser.full_name.trim(),
        email: newUser.email.trim() || null,
        role: newUser.role,
        password: newUser.password,
      });
      setShowAddUser(false);
      setNewUser({ username: "", full_name: "", email: "", role: "WAREHOUSE_MANAGER", password: "" });
      onNotify("User created successfully");
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create user";
      setUserFormError(msg);
      onNotify(msg);
    } finally {
      setCreatingUser(false);
    }
  };

  const handleRoleChange = async (u: UserProfile, role: UserRole) => {
    try {
      await api.updateUser(u.id, { role });
      onNotify(`Updated ${u.username} role to ${role}`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to update role");
    }
  };

  const handleToggleActive = async (u: UserProfile) => {
    try {
      await api.updateUser(u.id, { is_active: !u.is_active });
      onNotify(`${u.username} ${u.is_active ? "deactivated" : "activated"}`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to update user");
    }
  };

  const handleSaveAlertConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alertCfg) return;
    try {
      const updated = await api.updateAlertConfig(alertCfg);
      setAlertCfg(updated);
      onNotify("Alert thresholds & notification channels saved");
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to save alert settings");
    }
  };

  const handleDispatch = async () => {
    setDispatching(true);
    try {
      const res = await api.dispatchAlerts();
      onNotify(
        `Dispatched ${res.alert_count} alert(s) • Webhook: ${res.webhook} • Email: ${res.email}`
      );
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Dispatch failed");
    } finally {
      setDispatching(false);
    }
  };

  const uniqueActions = ["ALL", ...Array.from(new Set(auditLogs.map((l) => l.action)))];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSubTab("audit")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === "audit"
                ? "bg-slate-950 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <History className="h-4 w-4" /> User Audit Trail
          </button>
          <button
            onClick={() => setSubTab("users")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === "users"
                ? "bg-slate-950 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Users className="h-4 w-4" /> Users & RBAC ({users.length})
          </button>
          <button
            onClick={() => setSubTab("alerts")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === "alerts"
                ? "bg-slate-950 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <BellRing className="h-4 w-4" /> Alert Thresholds & Webhooks
          </button>
          <button
            onClick={() => setSubTab("settings")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === "settings"
                ? "bg-slate-950 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Globe className="h-4 w-4" /> Currency & Tax
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600">
          <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
          Active Role:{" "}
          <strong className="text-slate-950">{currentUser ? `${currentUser.username} (${currentUser.role})` : "Unauthenticated (Local Mode)"}</strong>
        </div>
      </div>

      {/* 1. AUDIT TRAIL */}
      {subTab === "audit" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-950">User Audit Trail</h2>
              <p className="text-xs text-slate-600">
                Immutable log of every stock adjustment, PO approval, sales shipment, cycle audit, and role change
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <input
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value)}
                placeholder="Filter by username..."
                className="w-44 rounded-xl border border-slate-300 bg-white px-3 py-1.5"
              />
              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5"
              >
                {uniqueActions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {auditLogs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
              No audit entries recorded yet. Sign in and perform a stock movement, cycle audit, or PO approval to see entries appear here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                  <tr>
                    <th className="py-2 pr-4">Timestamp</th>
                    <th className="py-2 pr-4">User & Role</th>
                    <th className="py-2 pr-4">Action</th>
                    <th className="py-2 pr-4">Entity</th>
                    <th className="py-2">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/80">
                      <td className="py-2 pr-4 font-mono text-[11px] text-slate-500">
                        {log.created_at.slice(0, 19).replace("T", " ")}
                      </td>
                      <td className="py-2 pr-4">
                        <span className="font-semibold text-slate-900">{log.username}</span>{" "}
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                          {log.user_role}
                        </span>
                      </td>
                      <td className="py-2 pr-4">
                        <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-700">
                          {log.action}
                        </span>
                      </td>
                      <td className="py-2 pr-4 font-mono text-slate-600">
                        {log.entity_type} #{log.entity_id}
                      </td>
                      <td className="py-2 text-slate-700">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. USERS & RBAC */}
      {subTab === "users" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-950">Users & Role-Based Access Control</h2>
              <p className="text-xs text-slate-600">
                Assign Admin, Warehouse Manager, Procurement, or read-only Viewer permissions
              </p>
            </div>
            <button
              onClick={() => {
                setUserFormError(null);
                setShowAddUser(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" /> Add User
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                <tr>
                  <th className="py-2 pr-4">User</th>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Role</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-4">
                      <div className="font-semibold text-slate-900">{u.full_name}</div>
                      <div className="font-mono text-[11px] text-slate-500">@{u.username}</div>
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600">{u.email || "—"}</td>
                    <td className="py-2.5 pr-4">
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="WAREHOUSE_MANAGER">WAREHOUSE_MANAGER</option>
                        <option value="PROCUREMENT">PROCUREMENT</option>
                        <option value="VIEWER">VIEWER</option>
                      </select>
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          u.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {u.is_active ? "ACTIVE" : "DISABLED"}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        onClick={() => handleToggleActive(u)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {u.is_active ? "Disable" : "Enable"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. ALERT THRESHOLDS & WEBHOOK / EMAIL */}
      {subTab === "alerts" && alertCfg && (
        <form onSubmit={handleSaveAlertConfig} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-950">Alert Thresholds & External Notifications</h2>
              <p className="text-xs text-slate-600">
                Configure automatic triggers for critical stockouts, IsolationForest anomalies, expiring lots, and optional Webhook / Email dispatch
              </p>
            </div>
            <button
              type="button"
              onClick={handleDispatch}
              disabled={dispatching}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-300 bg-cyan-50 px-3.5 py-2 font-semibold text-cyan-800 hover:bg-cyan-100 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" /> {dispatching ? "Sending..." : "Dispatch Alerts Now"}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block font-semibold text-slate-800">Critical Stockout Window (Days)</span>
              <input
                type="number"
                min={1}
                max={90}
                value={alertCfg.stockout_critical_days}
                onChange={(e) => setAlertCfg({ ...alertCfg, stockout_critical_days: Number(e.target.value) })}
                className="input-cls"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-semibold text-slate-800">Anomaly Score Threshold (0–100)</span>
              <input
                type="number"
                min={10}
                max={100}
                value={alertCfg.anomaly_score_threshold}
                onChange={(e) => setAlertCfg({ ...alertCfg, anomaly_score_threshold: Number(e.target.value) })}
                className="input-cls"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-semibold text-slate-800">FEFO Lot Expiry Warning (Days)</span>
              <input
                type="number"
                min={1}
                max={365}
                value={alertCfg.expiry_warning_days}
                onChange={(e) => setAlertCfg({ ...alertCfg, expiry_warning_days: Number(e.target.value) })}
                className="input-cls"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block font-semibold text-slate-800">Webhook URL (Slack / Discord / Teams / Custom)</span>
              <input
                type="url"
                value={alertCfg.webhook_url}
                onChange={(e) => setAlertCfg({ ...alertCfg, webhook_url: e.target.value })}
                placeholder="https://hooks.slack.com/services/..."
                className="input-cls"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-semibold text-slate-800">Email Recipients (comma-separated)</span>
              <input
                value={alertCfg.email_recipients}
                onChange={(e) => setAlertCfg({ ...alertCfg, email_recipients: e.target.value })}
                placeholder="ops@company.com, buyer@company.com"
                className="input-cls"
              />
            </label>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white hover:bg-indigo-500"
            >
              <Save className="h-3.5 w-3.5" /> Save Alert Rules
            </button>
          </div>
        </form>
      )}

      {/* 4. MULTI-CURRENCY & TAX SETTINGS */}
      {subTab === "settings" && bizSettings && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const saved = await api.updateSettings(bizSettings);
              setBizSettings(saved);
              onNotify(`Saved currency (${saved.currency_code}) & ${saved.tax_name} (${saved.default_tax_rate}%)`);
            } catch (err) {
              onNotify(err instanceof Error ? err.message : "Failed to save settings");
            }
          }}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 text-xs"
        >
          <div>
            <h2 className="text-base font-bold text-slate-950">Multi-Currency & Default Tax Settings</h2>
            <p className="text-xs text-slate-600">
              Choose your local currency and default sales tax / VAT % — applies automatically to dashboards, POs, invoices, and credit notes
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block font-semibold text-slate-800">Company / Business Name (on PDFs)</span>
              <input
                required
                value={bizSettings.company_name}
                onChange={(e) => setBizSettings({ ...bizSettings, company_name: e.target.value })}
                className="input-cls"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-semibold text-slate-800">Currency</span>
              <select
                value={bizSettings.currency_code}
                onChange={(e) => {
                  const code = e.target.value;
                  const map: Record<string, string> = {
                    USD: "$",
                    LKR: "Rs ",
                    EUR: "€",
                    GBP: "£",
                    INR: "₹",
                    AUD: "A$",
                    CAD: "C$",
                    JPY: "¥",
                  };
                  setBizSettings({ ...bizSettings, currency_code: code, currency_symbol: map[code] || code });
                }}
                className="input-cls"
              >
                <option value="USD">USD ($) — US Dollar</option>
                <option value="LKR">LKR (Rs) — Sri Lankan Rupee</option>
                <option value="EUR">EUR (€) — Euro</option>
                <option value="GBP">GBP (£) — British Pound</option>
                <option value="INR">INR (₹) — Indian Rupee</option>
                <option value="AUD">AUD (A$) — Australian Dollar</option>
                <option value="CAD">CAD (C$) — Canadian Dollar</option>
                <option value="JPY">JPY (¥) — Japanese Yen</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block font-semibold text-slate-800">Currency Symbol</span>
              <input
                value={bizSettings.currency_symbol}
                onChange={(e) => setBizSettings({ ...bizSettings, currency_symbol: e.target.value })}
                className="input-cls"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-semibold text-slate-800">Tax Label</span>
              <input
                value={bizSettings.tax_name}
                onChange={(e) => setBizSettings({ ...bizSettings, tax_name: e.target.value })}
                placeholder="VAT / GST / Sales Tax"
                className="input-cls"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-semibold text-slate-800">Default Tax Rate (%)</span>
              <input
                type="number"
                step="0.1"
                min={0}
                max={50}
                value={bizSettings.default_tax_rate}
                onChange={(e) => setBizSettings({ ...bizSettings, default_tax_rate: Number(e.target.value) })}
                className="input-cls"
              />
            </label>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white hover:bg-indigo-500"
            >
              <Save className="h-3.5 w-3.5" /> Save Currency & Tax Settings
            </button>
          </div>
        </form>
      )}

      {/* Modal: Add User */}
      {showAddUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-950 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold">Add ERP User</h3>
              <button onClick={() => setShowAddUser(false)} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              {userFormError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                  {userFormError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Username</span>
                  <input
                    required
                    value={newUser.username}
                    onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                    placeholder="jdoe"
                    className="input-cls"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Role</span>
                  <select
                    value={newUser.role}
                    onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                    className="input-cls"
                  >
                    <option value="ADMIN">ADMIN</option>
                    <option value="WAREHOUSE_MANAGER">WAREHOUSE_MANAGER</option>
                    <option value="PROCUREMENT">PROCUREMENT</option>
                    <option value="VIEWER">VIEWER</option>
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Full Name</span>
                <input
                  required
                  value={newUser.full_name}
                  onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                  placeholder="Jamie Doe"
                  className="input-cls"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Email</span>
                  <input
                    type="email"
                    value={newUser.email}
                    onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                    className="input-cls"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Password</span>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={newUser.password}
                    onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                    className="input-cls"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddUser(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {creatingUser ? "Creating..." : "Create User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
