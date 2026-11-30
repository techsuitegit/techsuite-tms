"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { LoadingSpinner } from "@/app/ui/components/loading-spinner";

export function SessionBootstrap({ children }: { children: React.ReactNode }) {
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const sessionStatus = useAuthStore((state) => state.sessionStatus);
  const router = useRouter();
  const [routerReady, setRouterReady] = useState(false);

  useEffect(() => {
    setRouterReady(true);
  }, []);

  useEffect(() => {
    if (!routerReady || !hasHydrated) return;
    if (sessionStatus === "unauthenticated") {
      router.replace("/login");
    }
  }, [hasHydrated, router, routerReady, sessionStatus]);

  if (!routerReady || !hasHydrated || sessionStatus !== "authenticated") {
    return (
      <div className="flex min-h-app-screen items-center justify-center bg-slate-50">
        <LoadingSpinner label="Checking session…" />
      </div>
    );
  }

  return <>{children}</>;
}
