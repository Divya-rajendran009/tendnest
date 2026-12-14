"use client";

import { BadgeCheck, Ban, Phone, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { errorMessage, type AdminHelper, type HelperStatus } from "@/app/lib/api";
import { formatDateTime, SKILL_LABELS } from "@/app/lib/format";
import { useApp } from "./app-context";

const TABS: { id: HelperStatus; label: string }[] = [
  { id: "pending", label: "Waiting for review" },
  { id: "verified", label: "Verified" },
  { id: "suspended", label: "Suspended" },
];

/** Operations: review helper applications. Only shown to admins; the API checks it too. */
export default function AdminPanel() {
  const { user, call, toast } = useApp();
  const [tab, setTab] = useState<HelperStatus>("pending");
  const [helpers, setHelpers] = useState<AdminHelper[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; action: "verify" | "suspend" } | null>(null);

  const load = useCallback(async () => {
    setHelpers(null);
    try {
      const result = await call<{ items: AdminHelper[] }>("/admin/helpers?status=" + tab);
      setHelpers(result.items);
      setError("");
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [call, tab]);

  useEffect(() => {
    if (user?.isAdmin) void load();
  }, [user?.isAdmin, load]);

  async function act(helper: AdminHelper, action: "verify" | "suspend") {
    if (busyId) return;
    setBusyId(helper.userId);
    try {
      await call("/admin/helpers/" + helper.userId + "/" + action, { method: "POST" });
      toast((helper.name || "Helper") + (action === "verify" ? " is verified and can go online." : " is suspended and taken offline."));
      setConfirm(null);
      await load();
    } catch (caught) {
      toast(errorMessage(caught), "error");
    } finally {
      setBusyId(null);
    }
  }

  if (!user?.isAdmin) {
    return (
      <section className="interior-view">
        <div className="empty-state"><h2>Admins only</h2><p>This page is for the TendNest operations team.</p></div>
      </section>
    );
  }

  return (
    <section className="interior-view">
      <div className="interior-heading">
        <div><h1>Helper applications</h1><p className="interior-subtitle">Verify a helper only after their ID, police verification and skills check are done.</p></div>
        <button className="secondary-button" onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
      </div>
      <div className="category-row" role="tablist" aria-label="Helper status">
        {TABS.map((item) => (
          <button key={item.id} role="tab" aria-selected={tab === item.id} className={tab === item.id ? "category-chip selected" : "category-chip"} onClick={() => { setTab(item.id); setConfirm(null); }}>
            {item.label}
          </button>
        ))}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {helpers === null && !error && <div className="loading-card">Loading…</div>}
      {helpers?.length === 0 && <div className="empty-search"><BadgeCheck size={22} /><strong>Nothing here</strong><p>No helpers with this status.</p></div>}
      <div className="booking-list">
        {helpers?.map((helper) => (
          <article className="booking-card" key={helper.userId}>
            <div className="booking-card-header">
              <div className="booking-title">
                <h2>{helper.name || "No name yet"}</h2>
                <p><Phone size={12} /> {helper.phone} · applied {formatDateTime(helper.appliedAt)}</p>
              </div>
            </div>
            <div className="booking-tasks">{helper.skills.map((skill) => <span key={skill}>{SKILL_LABELS[skill] ?? skill}</span>)}</div>
            {helper.bio && <p className="job-description">{helper.bio}</p>}
            <div className="booking-footer">
              {confirm?.id === helper.userId ? (
                <span className="confirm-inline">
                  <span>{confirm.action === "verify" ? "ID, police and skills checks are done?" : "Suspend and take them offline now?"}</span>
                  <button className={confirm.action === "verify" ? "button-primary" : "danger-button"} onClick={() => void act(helper, confirm.action)} disabled={busyId !== null}>
                    {confirm.action === "verify" ? "Yes, verify" : "Yes, suspend"}
                  </button>
                  <button className="text-button" onClick={() => setConfirm(null)}>Back</button>
                </span>
              ) : (
                <span className="action-row">
                  {helper.status !== "verified" && <button className="button-primary" onClick={() => setConfirm({ id: helper.userId, action: "verify" })}><BadgeCheck size={15} /> Verify</button>}
                  {helper.status !== "suspended" && <button className="secondary-button" onClick={() => setConfirm({ id: helper.userId, action: "suspend" })}><Ban size={15} /> Suspend</button>}
                </span>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
