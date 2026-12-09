"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { requestLoginSession } from "@/app/ui-services/ui-api-linkservice/login-session";

export type SessionStatus = "pending" | "authenticated" | "unauthenticated";

export type SessionUser = {
  fullName: string;
  email: string;
  role: string;
  phoneNumber?: string;
};

type AuthState = {
  hasHydrated: boolean;
  sessionStatus: SessionStatus;
  user: SessionUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  setHasHydrated: (value: boolean) => void;
  setSessionStatus: (status: SessionStatus) => void;
  applyTokens: (accessToken: string, refreshToken: string | null) => void;
  signIn: (login: string, password: string) => Promise<void>;
  logout: () => void;
};

const AUTH_STORAGE_KEY = "tms-web-auth";

const memoryStorage = {
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
};

function authStorage() {
  return typeof window === "undefined" ? memoryStorage : window.sessionStorage;
}

function clearBrowserAuth() {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
  window.localStorage.removeItem(AUTH_STORAGE_KEY);
}

function isUsableAccessToken(token: string | null | undefined) {
  if (!token?.trim()) return false;
  if (token === "local-session") return false;
  return token.split(".").length >= 2;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      hasHydrated: false,
      sessionStatus: "pending",
      user: null,
      accessToken: null,
      refreshToken: null,
      setHasHydrated: (value) => set({ hasHydrated: value }),
      setSessionStatus: (status) => set({ sessionStatus: status }),
      applyTokens: (accessToken, refreshToken) =>
        set({
          accessToken,
          refreshToken,
          sessionStatus: "authenticated",
        }),
      signIn: async (login, password) => {
        const session = await requestLoginSession(login, password);
        set({
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
          sessionStatus: "authenticated",
          user: session.user,
        });
      },
      logout: () => {
        clearBrowserAuth();
        set({
          user: null,
          accessToken: null,
          refreshToken: null,
          sessionStatus: "unauthenticated",
        });
      },
    }),
    {
      name: AUTH_STORAGE_KEY,
      storage: createJSONStorage(() => authStorage()),
      skipHydration: true,
      partialize: (state) => ({
        user: state.user,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
      }),
      onRehydrateStorage: () => (state, error) => {
        // Defer status updates until after React commit to avoid
        // "state update on a component that hasn't mounted yet".
        queueMicrotask(() => {
          const current = useAuthStore.getState();
          if (error || !isUsableAccessToken(current.accessToken)) {
            if (current.accessToken === "local-session") clearBrowserAuth();
            useAuthStore.setState({
              user: null,
              accessToken: null,
              refreshToken: null,
              sessionStatus: "unauthenticated",
              hasHydrated: true,
            });
            return;
          }
          useAuthStore.setState({
            sessionStatus: "authenticated",
            hasHydrated: true,
          });
        });
      },
    },
  ),
);
