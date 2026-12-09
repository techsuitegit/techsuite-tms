"use client";

import { Eye, Plus, Search } from "lucide-react";
import { FormEvent, PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import {
  formatClassesLabel,
  formatWindowLabel,
  listDgRestrictionZones,
  type DgRestrictionRecord,
} from "@/app/ui-services/ui-api-linkservice/dg-restriction-zones";
import { useMdmQueryStore } from "@/app/ui-services/state/mdm-query-store";
import { useLocalActiveStatus } from "@/app/ui/modules/masters/master-status";

const LIST_HREF = "/masters/dg-restriction-zones";

function statusPillClass(status: string) {
  if (status === "PENDING") return "bg-amber-100 text-amber-800";
  if (status === "PUBLISHED") return "bg-emerald-100 text-emerald-800";
  if (status === "REJECTED") return "bg-red-100 text-red-800";
  if (status === "ARCHIVED") return "bg-slate-300 text-slate-700";
  return "bg-slate-200 text-slate-700";
}

function sourcePillClass(sourceKind: string) {
  return sourceKind === "ILLUSTRATIVE" ? "bg-red-100 text-red-800" : "bg-slate-200 text-slate-700";
}

function kindPillClass(kindCode: string) {
  if (kindCode === "PROHIBIT") return "bg-red-100 text-red-800";
  if (kindCode === "TIME") return "bg-amber-100 text-amber-800";
  return "bg-sky-100 text-sky-800";
}

function StatusToggle({
  active,
  label,
  onToggle,
}: {
  active: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={`${label} ${active ? "Active" : "Inactive"}`}
      title={active ? "Active" : "Inactive"}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
        active ? "bg-[var(--primary)]" : "bg-slate-300"
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
          active ? "translate-x-[22px]" : "translate-x-[2px]"
        }`}
      />
    </button>
  );
}

export function DgRestrictionZonePage() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const queryVersion = useMdmQueryStore(
    (state) => (state.versions.mdm ?? 0) + (state.versions.dgRestrictionZones ?? 0),
  );
  const [rows, setRows] = useState<DgRestrictionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const { displayStatus, toggleStatus } = useLocalActiveStatus();
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);

  const loadRows = useCallback(async () => {
    if (!accessToken) {
      setRows([]);
      setError("Sign in is required to load DG restriction zones.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setRows(await listDgRestrictionZones(accessToken, { q: appliedQuery || undefined }));
    } catch (loadError) {
      setRows([]);
      setError(loadError instanceof Error ? loadError.message : "Unable to load DG restriction zones.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, appliedQuery]);

  useEffect(() => {
    if (!hasHydrated) return;
    void loadRows();
  }, [hasHydrated, loadRows, queryVersion]);

  const filtered = useMemo(() => rows, [rows]);

  function applySearch(event?: FormEvent) {
    event?.preventDefault();
    setAppliedQuery(searchInput.trim());
  }

  function onTablePointerDown(event: PointerEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest("button, a, input, select, textarea, label")) return;
    const scroller = tableScrollRef.current;
    if (!scroller) return;
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: scroller.scrollLeft,
      top: scroller.scrollTop,
    };
    scroller.setPointerCapture(event.pointerId);
  }

  function onTablePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const scroller = tableScrollRef.current;
    if (!drag || !scroller || drag.pointerId !== event.pointerId) return;
    scroller.scrollLeft = drag.left - (event.clientX - drag.x);
    scroller.scrollTop = drag.top - (event.clientY - drag.y);
  }

  function endTableDrag(event: PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  }

  const columnCount = 9;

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
              DG Restriction Zone
            </h1>
          </div>
          <label className="relative min-w-[180px] flex-1">
            <span className="sr-only">Search DG restriction zones</span>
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
          <a href={`${LIST_HREF}/new`} className="app-btn-primary py-1.5">
            <Plus size={15} />
            Create
          </a>
        </form>

        {error ? (
          <p className="shrink-0 border-b border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}

        <div
          ref={tableScrollRef}
          className="app-table-scroll min-h-0 flex-1 cursor-grab select-none overflow-auto overscroll-contain active:cursor-grabbing [scrollbar-width:thin]"
          onPointerDown={onTablePointerDown}
          onPointerMove={onTablePointerMove}
          onPointerUp={endTableDrag}
          onPointerCancel={endTableDrag}
        >
          <table className="app-data-table min-w-[1400px] text-left text-sm">
            <thead>
              <tr>
                <th className="whitespace-nowrap px-3 py-2.5">Zone</th>
                <th className="whitespace-nowrap px-3 py-2.5">Restriction</th>
                <th className="whitespace-nowrap px-3 py-2.5">Kind</th>
                <th className="whitespace-nowrap px-3 py-2.5">Window</th>
                <th className="whitespace-nowrap px-3 py-2.5">Classes</th>
                <th className="whitespace-nowrap px-3 py-2.5">Source</th>
                <th className="whitespace-nowrap px-3 py-2.5">Review due</th>
                <th className="whitespace-nowrap px-3 py-2.5">Status</th>
                <th className="app-table-actions-head px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={columnCount} className="px-4 py-10 text-center text-sm text-[var(--chrome-muted)]">
                    Loading DG restriction zones…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={columnCount} className="px-4 py-10 text-center text-sm text-[var(--chrome-muted)]">
                    No DG restriction zones match this filter. Researched zones arrive through request form 07.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const status = displayStatus(row.id, row.status);
                  return (
                    <tr
                      key={row.id}
                      className="cursor-pointer"
                      onClick={() => window.location.assign(`${LIST_HREF}/${encodeURIComponent(row.id)}`)}
                    >
                      <td className="whitespace-nowrap px-3 py-2.5 text-[var(--sidebar-text)]">{row.code}</td>
                      <td className="max-w-[220px] truncate whitespace-nowrap px-3 py-2.5">{row.name}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] ${kindPillClass(row.kindCode)}`}>
                            {row.kindCode}
                          </span>
                          {row.comparatorStatus === "NOT_IMPLEMENTED" ? (
                            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-600">
                              not checked
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {formatWindowLabel(row.windowFromMin, row.windowToMin)}
                      </td>
                      <td className="max-w-[160px] truncate whitespace-nowrap px-3 py-2.5">
                        {formatClassesLabel(row.dgClasses)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] ${sourcePillClass(row.sourceKind)}`}>
                            {row.sourceKind || "—"}
                          </span>
                          <span className="text-xs text-[var(--chrome-muted)]">{row.sourceRef}</span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">{row.reviewDue || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] ${statusPillClass(status)}`}>
                          {status}
                        </span>
                      </td>
                      <td className="app-table-actions-cell px-4 py-2.5" onClick={(event) => event.stopPropagation()}>
                        <div className="flex items-center justify-end gap-2">
                          <StatusToggle
                            active={status === "Active" || row.status === "PUBLISHED"}
                            label={row.code}
                            onToggle={() => toggleStatus(row.id, row.status)}
                          />
                          <a href={`${LIST_HREF}/${row.id}`} className="app-btn-secondary py-1 text-xs">
                            <Eye size={13} />
                            View
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr>
                <td
                  colSpan={columnCount}
                  className="sticky bottom-0 z-[4] border-t border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_78%,#eef4fb)] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--chrome-muted)]"
                >
                  {filtered.length} of {rows.length} DG restriction zones
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
