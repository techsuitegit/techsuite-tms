"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { COMPONENT_LABELS, formatDateLabel } from "@/app/ui/modules/tms/ranking/ranking-data";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import { fetchRankingWeightSet, type RankingWeightSet } from "@/app/ui-services/ui-api-linkservice/ranking";

export function RankingWeightSetDetailPage({ id }: { id: string }) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [weightSet, setWeightSet] = useState<RankingWeightSet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) {
      setError("Sign in is required.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setWeightSet(await fetchRankingWeightSet(accessToken, id));
    } catch (loadError) {
      if (loadError instanceof MdmClientError && loadError.status === 404) {
        setError("Weight set was not found.");
      } else {
        setError(loadError instanceof Error ? loadError.message : "Unable to load weight set.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, id]);

  useEffect(() => {
    if (!hasHydrated) return;
    void load();
  }, [hasHydrated, load]);

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--chrome-muted)]">
            Masters
          </p>
          <h1 className="font-[family-name:var(--font-cormorant)] text-2xl font-bold text-[var(--sidebar-text)]">
            {weightSet ? `${weightSet.code} v${weightSet.versionNo}` : "Ranking weight set"}
          </h1>
          <p className="mt-1 text-sm text-[var(--chrome-muted)]">
            Governed scoring policy — maker, checker and effective dating live here, not on the ranking screen.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/masters/ranking-weight-sets" className="app-btn-secondary py-1.5">
            All weight sets
          </Link>
          <Link href="/operations/ranking" className="app-btn-primary py-1.5">
            Ranking screen
          </Link>
        </div>
      </div>

      {loading ? <p className="text-sm text-[var(--chrome-muted)]">Loading…</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      {weightSet ? (
        <section className="app-surface-card space-y-4 p-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-sm">
            <p>
              <span className="text-[var(--chrome-muted)]">Status · </span>
              {weightSet.status}
            </p>
            <p>
              <span className="text-[var(--chrome-muted)]">Strategy · </span>
              {weightSet.orderingStrategy}
            </p>
            <p>
              <span className="text-[var(--chrome-muted)]">Valid from · </span>
              {formatDateLabel(weightSet.validFrom)}
            </p>
            <p>
              <span className="text-[var(--chrome-muted)]">Weight total · </span>
              {weightSet.totalWeightCheck}
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {weightSet.components.map((component) => (
              <div
                key={component.componentCode}
                className="rounded-lg border border-[color:var(--enterprise-border)] px-3 py-2"
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--chrome-muted)]">
                  {COMPONENT_LABELS[component.componentCode] ?? component.componentCode}
                </p>
                <p className="mt-1 text-xl font-bold">{component.weightMax}</p>
                <p className="text-[11px] text-[var(--chrome-muted)]">{component.caption}</p>
                {component.zeroAtDays != null ? (
                  <p className="mt-1 text-[11px]">zero at {component.zeroAtDays} days of cover</p>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
