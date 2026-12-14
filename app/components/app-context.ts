"use client";

import { createContext, useContext } from "react";
import type { AppConfig, AppNotification, RequestOptions, User } from "@/app/lib/api";
import type { SavedLocation } from "@/app/lib/geo";

/** A live update from the server: a notification, or a helper's position during a job. */
export type LiveEvent = {
  type: string;
  jobId: string | null;
  notification: AppNotification | null;
  data: unknown;
};

export type ToastTone = "success" | "error" | "info";

export type AppState = {
  /** False until saved data (session, location) has been read from this device. */
  ready: boolean;
  token: string | null;
  user: User | null;
  config: AppConfig | null;
  /** "error" means the API could not be reached. */
  connection: "connecting" | "online" | "error";
  retryConnection: () => void;
  location: SavedLocation | null;
  setLocation: (location: SavedLocation | null) => void;
  /** Calls the API with this person's session. Signs them out if the session has ended. */
  call: <T>(path: string, options?: Omit<RequestOptions, "token">) => Promise<T>;
  refreshUser: () => Promise<void>;
  /** Opens the login dialog; runs `afterLogin` once they are signed in. */
  openLogin: (afterLogin?: () => void) => void;
  logout: () => Promise<void>;
  /** Deletes this person's account on the server, then signs them out. Throws if the server refuses (open jobs, unpaid earnings). */
  deleteAccount: () => Promise<void>;
  subscribe: (listener: (event: LiveEvent) => void) => () => void;
  liveConnected: boolean;
  unreadCount: number;
  markAllRead: (upToId: string) => Promise<void>;
  toast: (message: string, tone?: ToastTone) => void;
  /**
   * Android's back button, in the app only. The screen registers a handler that steps back one level
   * (closes a dialog, leaves a deeper screen) and returns true, or returns false on Home so the app closes.
   */
  setBackHandler: (handler: (() => boolean) | null) => void;
};

export const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside <AppProvider>");
  return value;
}
