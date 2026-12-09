"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Search } from "lucide-react";

import { useAuthStore } from "@/app/store/auth-store";
import { formatDateLabel } from "@/app/ui/modules/tms/ranking/ranking-data";
import {
  fetchRankingQueue,
  runRanking,
  type RankingKpis,
  type RankingQueueItem,
  type RankingRunSummary,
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

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[color:var(--enterprise-border)] bg-white/70 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--chrome-muted)]">{label}</p>
      <p className="mt-1 text-lg font-bold text-[var(--sidebar-text)]">{value}</p>
    </div>
  );
}

export function RankingPage() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [rows, setRows] = useState<RankingQueueItem[]>([]);
  const [kpis, setKpis] = useState<RankingKpis | null>(null);
  const [run, setRun] = useState<RankingRunSummary | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");

  const loadQueue = useCallback(async () => {
    if (!accessToken) {
      setRows([]);
      setKpis(null);
      setRun(null);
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
      setKpis(result.kpis);
      setRun(result.run);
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

  async function onRunRanking() {
    if (!accessToken || running) return;
    setRunning(true);
    setError(null);
    try {
      await runRanking(accessToken, "ON_DEMAND");
      await loadQueue();
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : "Unable to run ranking.");
    } finally {
      setRunning(false);
    }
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
          <button
            type="button"
            className="app-btn-secondary py-1.5"
            onClick={() => void loadQueue()}
            disabled={loading || running}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
          <button
            type="button"
            className="app-btn-primary py-1.5"
            onClick={() => void onRunRanking()}
            disabled={loading || running || !accessToken}
          >
            {running ? "Running…" : "Run ranking"}
          </button>
          <Link href="/masters/ranking-weight-sets" className="app-btn-secondary py-1.5">
            Weight sets
          </Link>
        </form>

        <div className="grid shrink-0 gap-2 border-b border-[color:var(--enterprise-border)] px-3 py-2 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label="Pool size" value={String(kpis?.poolSize ?? "—")} />
          <Kpi
            label="Total demand"
            value={
              kpis
                ? `${kpis.totalDemand}${kpis.totalDemandUomCode ? ` ${kpis.totalDemandUomCode}` : ""}`
                : "—"
            }
          />
          <Kpi label="Excluded (flagged)" value={String(kpis?.excludedFlagged ?? "—")} />
          <Kpi
            label="Latest run"
            value={
              run
                ? `${run.status} · ${run.orderingStrategy || "—"}${run.finishedAt ? ` · ${formatDateLabel(run.finishedAt)}` : ""}`
                : "No completed run"
            }
          />
        </div>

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
                    No ranked orders yet. Run ranking once the qualification pool is ready.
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
