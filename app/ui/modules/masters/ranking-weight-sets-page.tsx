"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";

import { useAuthStore } from "@/app/store/auth-store";
import { formatDateLabel } from "@/app/ui/modules/tms/ranking/ranking-data";
import { fetchRankingWeightSets, type RankingWeightSet } from "@/app/ui-services/ui-api-linkservice/ranking";

const COLUMNS = [
  { key: "code", label: "Code" },
  { key: "name", label: "Name" },
  { key: "versionNo", label: "Version" },
  { key: "status", label: "Status" },
  { key: "orderingStrategy", label: "Strategy" },
  { key: "totalWeightCheck", label: "Weight total" },
  { key: "validFrom", label: "Valid from" },
] as const;

export function RankingWeightSetsPage() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [rows, setRows] = useState<RankingWeightSet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");

  const loadRows = useCallback(async () => {
    if (!accessToken) {
      setRows([]);
      setError("Sign in is required to load weight sets.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchRankingWeightSets(accessToken));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load weight sets.");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!hasHydrated) return;
    void loadRows();
  }, [hasHydrated, loadRows]);

  const filtered = useMemo(() => {
    const query = appliedQuery.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) =>
      [row.code, row.name, row.status, row.orderingStrategy, row.versionNo, row.validFrom]
        .map((value) => String(value ?? "").toLowerCase())
        .some((value) => value.includes(query)),
    );
  }, [appliedQuery, rows]);

  function applySearch(event?: FormEvent) {
    event?.preventDefault();
    setAppliedQuery(searchInput);
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <section className="app-surface-card flex min-h-0 flex-1 flex-col overflow-hidden p-0">
        <form
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_62%,white)] px-3 py-2"
          onSubmit={applySearch}
        >
          <div className="min-w-0 pr-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--chrome-muted)]">
              Masters
            </p>
            <h1 className="font-[family-name:var(--font-cormorant)] text-lg font-bold leading-none tracking-tight text-[var(--sidebar-text)]">
              Ranking Weight Sets
            </h1>
          </div>
          <label className="relative min-w-[180px] flex-1">
            <span className="sr-only">Search weight sets</span>
            <Search
              size={14}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--chrome-muted)]"
            />
            <input
              className="app-auth-field w-full py-1.5 pl-8 pr-3 text-sm"
              placeholder="Search any column"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </label>
          <button type="submit" className="app-btn-secondary py-1.5">
            <Search size={14} />
            Search
          </button>
          <Link href="/operations/ranking" className="app-btn-primary py-1.5">
            Open ranking
          </Link>
        </form>

        {error ? (
          <p className="shrink-0 border-b border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}

        <div className="app-table-scroll min-h-0 flex-1 overflow-auto [scrollbar-width:thin]">
          <table className="app-data-table min-w-[1100px] text-left text-sm">
            <thead>
              <tr>
                {COLUMNS.map((column) => (
                  <th key={column.key} className="whitespace-nowrap px-3 py-2.5">
                    {column.label}
                  </th>
                ))}
                <th className="app-table-actions-head px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={COLUMNS.length + 1} className="px-4 py-10 text-center text-sm text-[var(--chrome-muted)]">
                    Loading weight sets…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={COLUMNS.length + 1} className="px-4 py-10 text-center text-sm text-[var(--chrome-muted)]">
                    No weight sets match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap px-3 py-2.5 font-semibold">{row.code}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{row.name}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{row.versionNo}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{row.status}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{row.orderingStrategy}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{row.totalWeightCheck}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{formatDateLabel(row.validFrom)}</td>
                    <td className="app-table-actions-cell px-4 py-2.5 text-right">
                      <Link
                        href={`/masters/ranking-weight-sets/${encodeURIComponent(row.id)}`}
                        className="app-btn-secondary py-1 text-xs"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr>
                <td
                  colSpan={COLUMNS.length + 1}
                  className="sticky bottom-0 z-[4] border-t border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_78%,#eef4fb)] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--chrome-muted)]"
                >
                  {filtered.length} of {rows.length} weight sets
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
