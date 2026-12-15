"use client";

import { App as NativeApp } from "@capacitor/app";
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { Check, CircleAlert, Info, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ApiError, request, type AppConfig, type AppNotification, type RequestOptions, type User } from "@/app/lib/api";
import { loadSavedLocation, storeSavedLocation, type SavedLocation } from "@/app/lib/geo";
import { openLiveStream } from "@/app/lib/live";
import { AppContext, type AppState, type LiveEvent, type ToastTone } from "./app-context";
import LoginModal from "./login-modal";

const SESSION_KEY = "tendnest-session-v1";
const TOAST_MS = 4200;

/** Notification ids are big integers sent as text. */
function isNewerId(a: string, b: string | null): boolean {
  if (b === null) return true;
  return a.length !== b.length ? a.length > b.length : a > b;
}

function readToken(): string | null {
  try {
    const token = localStorage.getItem(SESSION_KEY);
    return token && /^tn_[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

function writeToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(SESSION_KEY, token);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Storage unavailable: the session lasts for this visit only.
  }
}

export default function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [connection, setConnection] = useState<AppState["connection"]>("connecting");
  const [connectAttempt, setConnectAttempt] = useState(0);
  const [location, setLocationState] = useState<SavedLocation | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loginOpen, setLoginOpen] = useState(false);
  const [toastState, setToastState] = useState<{ id: number; message: string; tone: ToastTone } | null>(null);

  const tokenRef = useRef<string | null>(null);
  const afterLoginRef = useRef<(() => void) | null>(null);
  const listenersRef = useRef(new Set<(event: LiveEvent) => void>());
  const lastNotificationIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backHandlerRef = useRef<(() => boolean) | null>(null);
  const loginOpenRef = useRef(false);
  loginOpenRef.current = loginOpen;

  const toast = useCallback((message: string, tone: ToastTone = "success") => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastState({ id: Date.now(), message, tone });
    toastTimerRef.current = setTimeout(() => setToastState(null), TOAST_MS);
  }, []);

  const clearSession = useCallback(() => {
    tokenRef.current = null;
    writeToken(null);
    setToken(null);
    setUser(null);
    setUnreadCount(0);
    lastNotificationIdRef.current = null;
  }, []);

  const call = useCallback(
    async <T,>(path: string, options: Omit<RequestOptions, "token"> = {}): Promise<T> => {
      const sentToken = tokenRef.current;
      try {
        return await request<T>(path, { ...options, token: sentToken });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401 && sentToken && sentToken === tokenRef.current) {
          clearSession();
          toast("Your session has ended. Please log in again.", "info");
        }
        throw error;
      }
    },
    [clearSession, toast],
  );

  // Read saved data from this device once.
  useEffect(() => {
    const savedToken = readToken();
    tokenRef.current = savedToken;
    setToken(savedToken);
    setLocationState(loadSavedLocation());
    setReady(true);
  }, []);

  // Load app settings and the signed-in user. Runs again when the person taps "Try again".
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setConnection("connecting");
    (async () => {
      try {
        const loaded = await request<AppConfig>("/config");
        if (cancelled) return;
        setConfig(loaded);
        const current = tokenRef.current;
        if (current) {
          try {
            const me = await request<User>("/me", { token: current });
            if (!cancelled && tokenRef.current === current) setUser(me);
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
              if (!cancelled && tokenRef.current === current) clearSession();
            } else {
              throw error;
            }
          }
        }
        if (!cancelled) setConnection("online");
      } catch {
        if (!cancelled) setConnection("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, connectAttempt, clearSession]);

  const refreshUser = useCallback(async () => {
    if (!tokenRef.current) return;
    const me = await call<User>("/me");
    setUser(me);
  }, [call]);

  const emit = useCallback((event: LiveEvent) => {
    for (const listener of listenersRef.current) {
      try {
        listener(event);
      } catch {
        // One broken screen must not stop the others from updating.
      }
    }
  }, []);

  const handleNotification = useCallback(
    (notification: AppNotification, showToast: boolean) => {
      if (!isNewerId(notification.id, lastNotificationIdRef.current)) return;
      lastNotificationIdRef.current = notification.id;
      if (!notification.readAt) setUnreadCount((count) => count + 1);
      if (showToast) toast(notification.title + " · " + notification.body, "info");
      emit({ type: notification.type, jobId: typeof notification.data?.jobId === "string" ? notification.data.jobId : null, notification, data: notification });
    },
    [emit, toast],
  );

  // Live updates while signed in.
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!token || !userId) return;
    let cancelled = false;
    let firstReady = true;

    // Start counting from the latest notification so only new ones pop up.
    request<{ items: AppNotification[]; unreadCount: number }>("/notifications?limit=1", { token })
      .then((result) => {
        if (cancelled) return;
        setUnreadCount(result.unreadCount);
        const latest = result.items[0];
        if (latest && isNewerId(latest.id, lastNotificationIdRef.current)) lastNotificationIdRef.current = latest.id;
      })
      .catch(() => undefined);

    const close = openLiveStream(token, {
      onConnected: () => setLiveConnected(true),
      onDisconnected: () => setLiveConnected(false),
      onUnauthorized: () => {
        if (tokenRef.current === token) clearSession();
      },
      onMessage: (message) => {
        if (message.event === "ready") {
          if (firstReady) {
            firstReady = false;
            return;
          }
          // Reconnected: fetch anything that arrived while the connection was down.
          const after = lastNotificationIdRef.current;
          if (!after) return;
          request<{ items: AppNotification[] }>("/notifications?limit=100&after=" + after, { token })
            .then((result) => {
              if (!cancelled) result.items.forEach((item, index) => handleNotification(item, index === result.items.length - 1));
            })
            .catch(() => undefined);
          return;
        }
        if (message.event === "helper_location") {
          const data = message.data as { jobId?: string };
          emit({ type: "helper_location", jobId: typeof data?.jobId === "string" ? data.jobId : null, notification: null, data: message.data });
          return;
        }
        const notification = message.data as AppNotification;
        if (notification && typeof notification.id === "string" && typeof notification.title === "string") {
          handleNotification(notification, true);
        }
      },
    });
    return () => {
      cancelled = true;
      close();
      setLiveConnected(false);
    };
  }, [token, userId, clearSession, emit, handleNotification]);

  const subscribe = useCallback((listener: (event: LiveEvent) => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const setLocation = useCallback((next: SavedLocation | null) => {
    storeSavedLocation(next);
    setLocationState(next);
  }, []);

  const openLogin = useCallback((afterLogin?: () => void) => {
    afterLoginRef.current = afterLogin ?? null;
    setLoginOpen(true);
  }, []);

  const completeLogin = useCallback(async (newToken: string): Promise<User> => {
    tokenRef.current = newToken;
    writeToken(newToken);
    setToken(newToken);
    const me = await request<User>("/me", { token: newToken });
    setUser(me);
    return me;
  }, []);

  const finishLogin = useCallback(() => {
    setLoginOpen(false);
    const next = afterLoginRef.current;
    afterLoginRef.current = null;
    if (next) setTimeout(next, 0);
  }, []);

  const logout = useCallback(async () => {
    const current = tokenRef.current;
    clearSession();
    if (current) {
      try {
        await request("/auth/logout", { method: "POST", token: current });
      } catch {
        // The session is already gone on this device; the server expires it anyway.
      }
    }
    toast("You're logged out.");
  }, [clearSession, toast]);

  const deleteAccount = useCallback(async () => {
    await call("/me/delete", { body: { confirm: true } });
    clearSession();
    toast("Your account has been deleted.");
  }, [call, clearSession, toast]);

  const setBackHandler = useCallback((handler: (() => boolean) | null) => {
    backHandlerRef.current = handler;
  }, []);

  // Android app only: the back button steps back through the app instead of closing it straight away.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let handle: PluginListenerHandle | null = null;
    let removed = false;
    void NativeApp.addListener("backButton", () => {
      if (loginOpenRef.current) {
        afterLoginRef.current = null;
        setLoginOpen(false);
        return;
      }
      if (backHandlerRef.current?.()) return;
      void NativeApp.exitApp();
    }).then((listener) => {
      if (removed) void listener.remove();
      else handle = listener;
    });
    return () => {
      removed = true;
      void handle?.remove();
    };
  }, []);

  const markAllRead = useCallback(
    async (upToId: string) => {
      await call("/notifications/read", { body: { upToId } });
      setUnreadCount(0);
    },
    [call],
  );

  const retryConnection = useCallback(() => setConnectAttempt((value) => value + 1), []);

  const value = useMemo<AppState>(
    () => ({
      ready, token, user, config, connection, retryConnection, location, setLocation, call, refreshUser,
      openLogin, logout, deleteAccount, subscribe, liveConnected, unreadCount, markAllRead, toast, setBackHandler,
    }),
    [ready, token, user, config, connection, retryConnection, location, setLocation, call, refreshUser, openLogin, logout, deleteAccount, subscribe, liveConnected, unreadCount, markAllRead, toast, setBackHandler],
  );

  const ToastIcon = toastState?.tone === "error" ? CircleAlert : toastState?.tone === "info" ? Info : Check;

  return (
    <AppContext.Provider value={value}>
      {children}
      {toastState && (
        <div className={"toast toast-" + toastState.tone} role={toastState.tone === "error" ? "alert" : "status"} key={toastState.id}>
          <ToastIcon size={16} />
          <span>{toastState.message}</span>
          <button onClick={() => setToastState(null)} aria-label="Dismiss"><X size={15} /></button>
        </div>
      )}
      {loginOpen && (
        <LoginModal
          testMode={config?.testMode ?? false}
          onClose={() => {
            afterLoginRef.current = null;
            setLoginOpen(false);
          }}
          completeLogin={completeLogin}
          onFinished={finishLogin}
        />
      )}
    </AppContext.Provider>
  );
}
