"use client";

import { Eye, Plus, Search } from "lucide-react";
import { FormEvent, PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { listVendors } from "@/app/ui-services/ui-api-linkservice/vendors";
import {
  DUMMY_VENDORS,
  VENDOR_COLUMNS,
  type VendorRecord,
} from "@/app/ui/modules/masters/vendor-data";
import { useLocalActiveStatus } from "@/app/ui/modules/masters/master-status";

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

function cellValue(row: VendorRecord, key: (typeof VENDOR_COLUMNS)[number]["key"]) {
  return row[key];
}

export function VendorPage() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [rows, setRows] = useState<VendorRecord[]>([]);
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
      setError("Sign in is required to load vendors.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const items = await listVendors(accessToken);
      setRows(items.length ? items : DUMMY_VENDORS);
    } catch (loadError) {
      setRows(DUMMY_VENDORS);
      setError(loadError instanceof Error ? loadError.message : "Unable to load vendors.");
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
      VENDOR_COLUMNS.some((column) => String(row[column.key]).toLowerCase().includes(query)),
    );
  }, [appliedQuery, rows]);

  function applySearch(event?: FormEvent) {
    event?.preventDefault();
    setAppliedQuery(searchInput);
  }

  function onToggleStatus(row: VendorRecord) {
    toggleStatus(row.id, row.active === "Yes" ? "ACTIVE" : "INACTIVE");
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
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  }

  const columnCount = VENDOR_COLUMNS.length + 1;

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
              Vendor / Supplier
            </h1>
          </div>
          <label className="relative min-w-[180px] flex-1">
            <span className="sr-only">Search vendors</span>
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
          <a href="/masters/vendor-supplier/create" className="app-btn-primary py-1.5">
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
          <table className="app-data-table min-w-[1680px] text-left text-sm">
            <thead>
              <tr>
                {VENDOR_COLUMNS.map((column) => (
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
                  <td
                    colSpan={columnCount}
                    className="px-4 py-10 text-center text-sm text-[var(--chrome-muted)]"
                  >
                    Loading vendors…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={columnCount}
                    className="px-4 py-10 text-center text-sm text-[var(--chrome-muted)]"
                  >
                    No vendors match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const seed = row.active === "Yes" ? "ACTIVE" : "INACTIVE";
                  const status = displayStatus(row.id, seed);
                  return (
                  <tr key={row.id}>
                    {VENDOR_COLUMNS.map((column) => (
                      <td
                        key={column.key}
                        className="max-w-[220px] truncate whitespace-nowrap px-3 py-2.5 text-[var(--sidebar-text)]"
                        title={column.key === "status" ? status : String(cellValue(row, column.key))}
                      >
                        {column.key === "status" ? status : cellValue(row, column.key)}
                      </td>
                    ))}
                    <td className="app-table-actions-cell px-4 py-2.5">
                      <div className="flex items-center justify-end gap-2">
                        <StatusToggle
                          active={status === "Active"}
                          label={row.code}
                          onToggle={() => onToggleStatus(row)}
                        />
                        <span className="min-w-[4.5rem] text-xs font-semibold uppercase tracking-[0.08em] text-[var(--sidebar-text)]">
                          {status}
                        </span>
                        <a
                          href={`/masters/vendor-supplier/${row.id}`}
                          className="app-btn-secondary py-1 text-xs"
                        >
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
                  {filtered.length} of {rows.length} vendors
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
