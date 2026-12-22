"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import {
  formatDateLabel,
  formatDateTimeLabel,
} from "@/app/ui/modules/tms/stock-reservation/stock-reservation-data";
import { getReservation, type ReservationRecord } from "@/app/ui-services/ui-api-linkservice/reservations";

const LIST_HREF = "/tms/stock-and-reservation";

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="block min-w-0">
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--chrome-muted)]">{label}</p>
      <p className="text-sm text-[var(--sidebar-text)]">{value || "—"}</p>
    </div>
  );
}

export function StockReservationViewPage({ recordId }: { recordId: string }) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [record, setRecord] = useState<ReservationRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasHydrated) return;
    if (!accessToken) {
      setLoading(false);
      setError("Sign in is required to open this reservation.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getReservation(accessToken, recordId)
      .then((item) => {
        if (!cancelled) setRecord(item);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load reservation.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated, recordId]);

  const customer = record ? record.customerName || record.customerCode : "";
  const orderCustomer = record ? [record.orderNo, customer].filter(Boolean).join(" · ") : "";
  const quantity = record
    ? `${record.reservedQty}${record.reservedQtyUom ? ` ${record.reservedQtyUom}` : ""}`
    : "";

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <section className="app-surface-card flex min-h-0 flex-1 flex-col overflow-hidden p-0">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[color:var(--chrome-border)]/70 bg-[color-mix(in_srgb,var(--chrome-from)_62%,white)] px-5 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <a href={LIST_HREF} className="app-btn-secondary py-1.5">
              <ArrowLeft size={14} />
              Back
            </a>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--chrome-muted)]">
                TMS · Stock and Reservation
              </p>
              <h1 className="mt-0.5 font-[family-name:var(--font-cormorant)] text-xl font-bold tracking-tight text-[var(--sidebar-text)]">
                {record?.reservationNo || "View reservation"}
              </h1>
            </div>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {error ? (
            <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          ) : null}
          {loading ? <p className="text-sm text-[var(--chrome-muted)]">Loading reservation…</p> : null}
          {record ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Reservation" value={record.reservationNo} />
              <Field label="Order & customer" value={orderCustomer} />
              <Field label="Terminal" value={record.terminalName || record.terminalCode} />
              <Field label="Product" value={record.materialName || record.materialCode} />
              <Field label="Quantity" value={quantity} />
              <Field label="Reserve date" value={formatDateLabel(record.reserveDate)} />
              <Field label="Expires" value={formatDateTimeLabel(record.expiresAt)} />
              <Field label="Status" value={record.status} />
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
