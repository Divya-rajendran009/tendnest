"use client";

import { ArrowRight, Bell, LogIn, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { errorMessage, type AppNotification } from "@/app/lib/api";
import { timeAgo } from "@/app/lib/format";
import { useApp } from "./app-context";

/** Notifications that are about the person's work as a helper, not their own requests. */
export const HELPER_NOTIFICATION_TYPES = ["job_available", "job_cancelled", "helper_verified"];

export default function NotificationsView({ onOpen }: { onOpen: (notification: AppNotification) => void }) {
  const { ready, token, call, subscribe, markAllRead, openLogin } = useApp();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await call<{ items: AppNotification[]; unreadCount: number }>("/notifications?limit=50");
      setItems(result.items);
      setError("");
      const latest = result.items[0];
      if (latest && result.unreadCount > 0) await markAllRead(latest.id);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [call, markAllRead]);

  useEffect(() => {
    if (token) void load();
    else setItems(null);
  }, [token, load]);

  useEffect(
    () =>
      subscribe((event) => {
        if (event.notification) void load();
      }),
    [subscribe, load],
  );

  return (
    <section className="interior-view">
      <div className="interior-heading">
        <div><h1>Notifications</h1><p className="interior-subtitle">Updates on your requests and jobs.</p></div>
        {token && <button className="secondary-button" onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>}
      </div>
      {ready && !token && (
        <div className="empty-state">
          <div className="empty-illustration"><LogIn size={27} /></div>
          <h2>Log in to see your notifications.</h2>
          <button className="button-primary" onClick={() => openLogin()}>Log in <ArrowRight size={16} /></button>
        </div>
      )}
      {token && error && <p className="form-error" role="alert">{error}</p>}
      {token && items === null && !error && <div className="loading-card">Loading…</div>}
      {items?.length === 0 && (
        <div className="empty-state"><div className="empty-illustration"><Bell size={27} /></div><h2>You&apos;re all caught up.</h2><p>We&apos;ll let you know when something changes.</p></div>
      )}
      {items && items.length > 0 && (
        <ul className="notification-list">
          {items.map((item) => (
            <li key={item.id}>
              <button className={item.readAt ? "notification-item" : "notification-item unread"} onClick={() => onOpen(item)}>
                <span className="notification-dot-small" aria-hidden="true" />
                <span className="notification-copy"><strong>{item.title}</strong><span>{item.body}</span></span>
                <time dateTime={item.createdAt}>{timeAgo(item.createdAt)}</time>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
