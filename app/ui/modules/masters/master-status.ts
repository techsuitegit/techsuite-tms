"use client";

import { useCallback, useState } from "react";

export function isMasterActive(status: string) {
  const value = status.trim().toUpperCase();
  return value === "PUBLISHED" || value === "ACTIVE";
}

export function masterStatusLabel(status: string): "Active" | "Inactive" {
  return isMasterActive(status) ? "Active" : "Inactive";
}

export function useLocalActiveStatus() {
  const [statusById, setStatusById] = useState<Record<string, "Active" | "Inactive">>({});

  const displayStatus = useCallback(
    (id: string, status: string) => statusById[id] ?? masterStatusLabel(status),
    [statusById],
  );

  const toggleStatus = useCallback((id: string, status: string) => {
    setStatusById((current) => {
      const now = current[id] ?? masterStatusLabel(status);
      return { ...current, [id]: now === "Active" ? "Inactive" : "Active" };
    });
  }, []);

  return { displayStatus, toggleStatus };
}
