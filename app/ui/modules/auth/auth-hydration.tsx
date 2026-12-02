"use client";

import { useEffect } from "react";

import { useAuthStore } from "@/app/store/auth-store";

/**
 * Rehydrates persisted auth only after the client has mounted so Zustand
 * updates and router redirects do not race Next.js initialization.
 */
export function AuthHydration() {
  useEffect(() => {
    void useAuthStore.persist.rehydrate();
  }, []);

  return null;
}
