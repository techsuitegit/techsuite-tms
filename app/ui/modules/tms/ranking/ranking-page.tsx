"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";

import { useAuthStore } from "@/app/store/auth-store";
import { formatDateLabel } from "@/app/ui/modules/tms/ranking/ranking-data";
import {
  fetchRankingQueue,
  type RankingQueueItem,
} from "@/app/ui-services/ui-api-linkservice/ranking";

const COLUMNS = [
  { key: "rankPosition", label: "Rank" },
  { key: "orderNo", label: "Order" },
  { key: "customerName", label: "Customer" },
  { key: "materialCode", label: "Material" },
  { key: "mode", label: "Mode" },
  { key: "dueDate", label: "Due" },
  { key: "riskBand", label: "Risk" },
  { key: "runOutDays", label: "Run-out days" },
  { key: "totalScore", label: "Score" },
  { key: "rankSource", label: "Source" },
] as const;

export function RankingPage() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [rows, setRows] = useState<RankingQueueItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");

  const loadQueue = useCallback(async () => {
    if (!accessToken) {
      setRows([]);
      setTotal(0);
      setError("Sign in is required to load ranking.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await fetchRankingQueue(accessToken);
      setRows(result.items);
      setTotal(result.total);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load ranking queue.");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!hasHydrated) return;
    void loadQueue();
  }, [hasHydrated, loadQueue]);

  const filtered = useMemo(() => {
    const query = appliedQuery.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) =>
      [
        row.rankPosition,
        row.orderNo,
        row.customerCode,
        row.customerName,
        row.materialCode,
        row.mode,
        row.dueDate,
        row.riskBand,
        row.rankSource,
        row.totalScore,
      ]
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
              TMS
            </p>
            <h1 className="font-[family-name:var(--font-cormorant)] text-lg font-bold leading-none tracking-tight text-[var(--sidebar-text)]">
              Ranking and Prioritisation
            </h1>
          </div>
          <label className="relative min-w-[180px] flex-1">
            <span className="sr-only">Search ranking queue</span>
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
          <a href="/operations/ranking/create" className="app-btn-primary py-1.5">
            <Plus size={15} />
            Create
          </a>
        </form>

        {error ? (
          <p className="shrink-0 border-b border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}

        <div className="app-table-scroll min-h-0 flex-1 overflow-auto [scrollbar-width:thin]">
          <table className="app-data-table min-w-[1200px] text-left text-sm">
            <thead>
              <tr>
                {COLUMNS.map((column) => (
                  <th key={column.key} className="whitespace-nowrap px-3 py-2.5">
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={COLUMNS.length} className="px-4 py-10 text-center text-sm text-[var(--chrome-muted)]">
                    Loading ranking queue…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={COLUMNS.length} className="px-4 py-10 text-center text-sm text-[var(--chrome-muted)]">
                    No ranked orders match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr key={`${row.orderId}-${row.rankPosition}`}>
                    <td className="whitespace-nowrap px-3 py-2.5 font-semibold">{row.rankPosition}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{row.orderNo}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span className="font-medium">{row.customerName || "—"}</span>
                      {row.customerCode ? (
                        <span className="ml-1 text-[var(--chrome-muted)]">({row.customerCode})</span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">{row.materialCode || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{row.mode || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{formatDateLabel(row.dueDate)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{row.riskBand || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{row.runOutDays}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{row.totalScore}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{row.rankSource || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr>
                <td
                  colSpan={COLUMNS.length}
                  className="sticky bottom-0 z-[4] border-t border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_78%,#eef4fb)] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--chrome-muted)]"
                >
                  {filtered.length} of {total || rows.length} ranked orders
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
