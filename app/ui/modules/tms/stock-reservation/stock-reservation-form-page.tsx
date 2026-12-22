"use client";

import { ArrowLeft } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { listMaterials } from "@/app/ui-services/ui-api-linkservice/materials";
import { listShippingPoints } from "@/app/ui-services/ui-api-linkservice/shipping-points";
import { getStorageTank } from "@/app/ui-services/ui-api-linkservice/storage-tanks";
import {
  getReservation,
  getReservationOrder,
  listReservationEvents,
  listReservationReasonCodes,
  listReservations,
  listStockDeclarations,
  listTerminalStock,
  type ReservationEvent,
  type ReservationReasonCode,
} from "@/app/ui-services/ui-api-linkservice/reservations";

const LIST_HREF = "/tms/stock-and-reservation";
const fieldClass = "app-auth-field px-3 py-2.5 text-sm";
const STATUSES = ["ACTIVE", "EXPIRING", "EXPIRED", "RELEASED", "CONSUMED", "PENDING_COUNTERSIGN"];
const OUTCOMES = ["RESERVED", "SHORT", "UNVERIFIED"];
const FALLBACK_REASON_CODES: ReservationReasonCode[] = [
  { code: "RSN_TERMINAL_OUTAGE", label: "Terminal outage or bay queue", appliesTo: "REASSIGN" },
  { code: "RSN_PRODUCT_UNAVAILABLE", label: "Product not available at the derived terminal", appliesTo: "REASSIGN" },
  { code: "RSN_LOADING_WINDOW", label: "Loading window at the derived terminal does not fit the trip", appliesTo: "REASSIGN" },
  { code: "RSN_SUPERVISOR_INSTRUCTION", label: "Supervisor instruction", appliesTo: "REASSIGN" },
  { code: "REL_TRIP_CANCELLED", label: "Trip cancelled", appliesTo: "RELEASE" },
  { code: "REL_ORDER_UNQUALIFIED", label: "Order no longer qualified", appliesTo: "RELEASE" },
  { code: "REL_STOP_UNASSIGNED", label: "Stop removed from the confirmed trip", appliesTo: "RELEASE" },
  { code: "REL_PLAN_DISCARDED", label: "Confirmed plan discarded and rebuilt", appliesTo: "RELEASE" },
  { code: "EXT_LOADING_DELAYED", label: "Loading delayed, window extended", appliesTo: "EXTEND" },
];

const TABS = [
  { id: "queue", label: "Queue" },
  { id: "strip", label: "Strip" },
  { id: "filter", label: "Filter" },
  { id: "detail", label: "Detail" },
  { id: "reassign", label: "Reassign" },
  { id: "release", label: "Release" },
  { id: "declare", label: "Declare" },
] as const;

type TabId = (typeof TABS)[number]["id"];

type QueueRowForm = {
  id: string;
  terminal: string;
  declared: string;
  committed: string;
  available: string;
  pesoLicence: string;
  declareQty: string;
};

type StripForm = {
  declared: string;
  committed: string;
  available: string;
  pesoLicence: string;
  declareQty: string;
};

type FilterForm = {
  status: string;
  outcome: string;
  terminal: string;
  product: string;
  reserveDate: string;
  expiringBefore: string;
};

type DetailForm = {
  order: string;
  customer: string;
  shipTo: string;
  requested: string;
  qualified: string;
  dueDate: string;
  terminal: string;
  racks: string;
  bays: string;
  operatingDay: string;
  pesoLicence: string;
  candidateSet: string;
  eventList: string;
};

type ReassignForm = {
  targetTerminal: string;
  reasonCode: string;
  grounds: string;
  reference: string;
  newExpiry: string;
  extendReasonCode: string;
  extendGrounds: string;
  extendReference: string;
};

type ReleaseForm = {
  reasonCode: string;
  grounds: string;
  reference: string;
};

type DeclareForm = {
  declaredQuantity: string;
  currentRevision: string;
};

const EMPTY_QUEUE_ROW: QueueRowForm = {
  id: "queue-1",
  terminal: "",
  declared: "",
  committed: "",
  available: "",
  pesoLicence: "",
  declareQty: "",
};

const EMPTY_STRIP: StripForm = {
  declared: "",
  committed: "",
  available: "",
  pesoLicence: "",
  declareQty: "",
};

const EMPTY_FILTER: FilterForm = {
  status: "",
  outcome: "",
  terminal: "",
  product: "",
  reserveDate: "",
  expiringBefore: "",
};

const EMPTY_DETAIL: DetailForm = {
  order: "",
  customer: "",
  shipTo: "",
  requested: "",
  qualified: "",
  dueDate: "",
  terminal: "",
  racks: "",
  bays: "",
  operatingDay: "",
  pesoLicence: "",
  candidateSet: "",
  eventList: "",
};

const EMPTY_REASSIGN: ReassignForm = {
  targetTerminal: "",
  reasonCode: "",
  grounds: "",
  reference: "",
  newExpiry: "",
  extendReasonCode: "",
  extendGrounds: "",
  extendReference: "",
};

const EMPTY_RELEASE: ReleaseForm = {
  reasonCode: "",
  grounds: "",
  reference: "",
};

const EMPTY_DECLARE: DeclareForm = {
  declaredQuantity: "",
  currentRevision: "",
};

const QUEUE_FIELDS: { key: keyof Omit<QueueRowForm, "id">; label: string; placeholder: string }[] = [
  { key: "terminal", label: "Terminal", placeholder: "Enter terminal" },
  { key: "declared", label: "Declared", placeholder: "Enter declared" },
  { key: "committed", label: "Committed", placeholder: "Enter committed" },
  { key: "available", label: "Available", placeholder: "Enter available" },
  { key: "pesoLicence", label: "PESO licence", placeholder: "Enter PESO licence" },
  { key: "declareQty", label: "Declare", placeholder: "Enter declare" },
];

const STRIP_FIELDS: { key: keyof StripForm; label: string; placeholder: string }[] = [
  { key: "declared", label: "Declared", placeholder: "Enter declared" },
  { key: "committed", label: "Committed", placeholder: "Enter committed" },
  { key: "available", label: "Available", placeholder: "Enter available" },
  { key: "pesoLicence", label: "PESO licence", placeholder: "Enter PESO licence" },
  { key: "declareQty", label: "Declare", placeholder: "Enter declare" },
];

function qtyLabel(value: string, uom: string) {
  if (!value) return "";
  return uom ? `${value} ${uom}` : value;
}

function toDateTimeLocal(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.length >= 16 ? value.slice(0, 16) : "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function codesFor(items: ReservationReasonCode[], appliesTo: string) {
  const matched = items.filter((item) => item.appliesTo === appliesTo);
  return matched.length ? matched : FALLBACK_REASON_CODES.filter((item) => item.appliesTo === appliesTo);
}

function candidateLabel(row: Record<string, unknown>) {
  const name = String(row.terminalName || row.terminalCode || row.terminalId || "").trim();
  const km = row.roadKm == null || row.roadKm === "" ? "" : `${row.roadKm} km`;
  const score = row.score == null || row.score === "" ? "" : `score ${row.score}`;
  const rejected = String(row.rejectedBecause ?? "").trim();
  return [name, km, score, rejected].filter(Boolean).join(" · ");
}

function formatCandidates(events: ReservationEvent[]) {
  const source = [...events].reverse().find((event) => event.candidates.length) ?? events[0];
  if (!source?.candidates.length) return "";
  return source.candidates.map(candidateLabel).filter(Boolean).join("\n");
}

function formatEvents(events: ReservationEvent[]) {
  return events
    .map((event) =>
      [event.seq, event.eventType, event.occurredAt.slice(0, 19).replace("T", " "), event.reasonText]
        .filter(Boolean)
        .join(" · "),
    )
    .filter(Boolean)
    .join("\n");
}

function Field({
  label,
  children,
  wide,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={`block min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--chrome-muted)]">
        {label}
      </span>
      {children}
    </label>
  );
}

export function StockReservationFormPage() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("queue");
  const [queue, setQueue] = useState<QueueRowForm[]>([EMPTY_QUEUE_ROW]);
  const [strip, setStrip] = useState<StripForm>(EMPTY_STRIP);
  const [filter, setFilter] = useState<FilterForm>(EMPTY_FILTER);
  const [detail, setDetail] = useState<DetailForm>(EMPTY_DETAIL);
  const [reassign, setReassign] = useState<ReassignForm>(EMPTY_REASSIGN);
  const [release, setRelease] = useState<ReleaseForm>(EMPTY_RELEASE);
  const [declareForm, setDeclareForm] = useState<DeclareForm>(EMPTY_DECLARE);
  const [terminals, setTerminals] = useState<{ id: string; name: string }[]>([]);
  const [products, setProducts] = useState<string[]>([]);
  const [reasonCodes, setReasonCodes] = useState<ReservationReasonCode[]>(FALLBACK_REASON_CODES);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasHydrated || !accessToken) return;
    let cancelled = false;
    void Promise.all([
      listTerminalStock(accessToken),
      listShippingPoints(accessToken).catch(() => []),
      listMaterials(accessToken).catch(() => []),
      listReservations(accessToken).catch(() => ({ items: [], total: 0 })),
      listReservationReasonCodes(accessToken).catch(() => FALLBACK_REASON_CODES),
    ])
      .then(async ([positions, shippingPoints, materials, reservations, loadedReasons]) => {
        if (cancelled) return;
        setReasonCodes(loadedReasons.length ? loadedReasons : FALLBACK_REASON_CODES);
        const firstPosition = positions[0];
        const declarations = firstPosition
          ? await listStockDeclarations(accessToken, firstPosition.terminalId, firstPosition.materialId).catch(() => [])
          : [];
        const currentDeclaration = declarations.find((item) => item.isCurrent) ?? declarations[0];
        setDeclareForm({
          declaredQuantity: qtyLabel(
            currentDeclaration?.declaredQty || firstPosition?.declaredQty || "",
            currentDeclaration?.uomCode || firstPosition?.uomCode || "",
          ),
          currentRevision: currentDeclaration?.revisionNo || "",
        });
        const pesoById = new Map(shippingPoints.map((item) => [item.id, item.permitExpiry]));
        const pesoByCode = new Map(shippingPoints.map((item) => [item.code, item.permitExpiry]));
        const nextQueue = positions.length
          ? positions.map((position) => ({
              id: position.id,
              terminal: position.terminalName || position.terminalCode,
              declared: qtyLabel(position.declaredQty, position.uomCode),
              committed: qtyLabel(position.committedQty, position.uomCode),
              available: qtyLabel(position.availableQty, position.uomCode),
              pesoLicence: pesoById.get(position.terminalId) || pesoByCode.get(position.terminalCode) || "",
              declareQty: "",
            }))
          : [EMPTY_QUEUE_ROW];
        setQueue(nextQueue);
        const first = nextQueue[0];
        setStrip({
          declared: first?.declared ?? "",
          committed: first?.committed ?? "",
          available: first?.available ?? "",
          pesoLicence: first?.pesoLicence ?? "",
          declareQty: "",
        });
        setTerminals(
          shippingPoints.map((item) => ({
            id: item.id,
            name: item.name || item.code,
          })),
        );
        setProducts(
          [...new Set([...materials.map((item) => item.code), ...positions.map((item) => item.materialCode)])].filter(
            Boolean,
          ),
        );

        const firstReservation = reservations.items[0];
        if (!firstReservation) {
          setDetail(EMPTY_DETAIL);
          setReassign(EMPTY_REASSIGN);
          setRelease(EMPTY_RELEASE);
          return;
        }
        const reservation = await getReservation(accessToken, firstReservation.id).catch(() => firstReservation);
        const order = reservation.orderId
          ? await getReservationOrder(accessToken, reservation.orderId).catch(() => null)
          : null;
        const tank =
          order?.storageTankId
            ? await getStorageTank(accessToken, order.storageTankId).catch(() => null)
            : null;
        const events = await listReservationEvents(accessToken, reservation.id).catch(() => []);
        if (cancelled) return;
        const terminal =
          shippingPoints.find((item) => item.id === reservation.terminalId) ||
          shippingPoints.find((item) => item.code === reservation.terminalCode);
        const reasonCatalog = loadedReasons.length ? loadedReasons : FALLBACK_REASON_CODES;
        const reassignCode = codesFor(reasonCatalog, "REASSIGN").some((item) => item.code === reservation.reasonCode)
          ? reservation.reasonCode
          : "";
        const releaseCode = codesFor(reasonCatalog, "RELEASE").some((item) => item.code === reservation.reasonCode)
          ? reservation.reasonCode
          : "";
        const uom = reservation.reservedQtyUom || order?.requestedQtyUom || "";
        setDetail({
          order: reservation.orderNo || order?.orderNo || "",
          customer: reservation.customerName || reservation.customerCode || order?.customerName || order?.customerCode || "",
          shipTo: tank?.name || tank?.code || order?.storageTankCode || "",
          requested: qtyLabel(reservation.requestedQty || order?.requestedQty || "", uom),
          qualified: qtyLabel(reservation.qualifiedQty || order?.qualifiedQty || "", uom),
          dueDate: order?.dueDate || "",
          terminal: reservation.terminalName || reservation.terminalCode || terminal?.name || "",
          racks: terminal?.productStocked || reservation.terminalRacksProduct,
          bays: terminal?.loadingBays || "",
          operatingDay: terminal?.openingHours || "",
          pesoLicence: terminal?.permitExpiry || reservation.terminalPesoValidToDate || "",
          candidateSet: formatCandidates(events),
          eventList: formatEvents(events),
        });
        setReassign({
          targetTerminal: "",
          reasonCode: reassignCode,
          grounds: reservation.reasonText || "",
          reference: reservation.reservationNo || "",
          newExpiry: toDateTimeLocal(reservation.expiresAt),
          extendReasonCode: "",
          extendGrounds: "",
          extendReference: reservation.reservationNo || "",
        });
        setRelease({
          reasonCode: releaseCode,
          grounds: reservation.reasonText || "",
          reference: reservation.reservationNo || "",
        });
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load stock queue.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated]);

  function updateQueue(index: number, key: keyof Omit<QueueRowForm, "id">, value: string) {
    setQueue((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)),
    );
  }

  function updateStrip<K extends keyof StripForm>(key: K, value: StripForm[K]) {
    setStrip((current) => ({ ...current, [key]: value }));
  }

  function updateFilter<K extends keyof FilterForm>(key: K, value: FilterForm[K]) {
    setFilter((current) => ({ ...current, [key]: value }));
  }

  function updateDetail<K extends keyof DetailForm>(key: K, value: DetailForm[K]) {
    setDetail((current) => ({ ...current, [key]: value }));
  }

  function updateReassign<K extends keyof ReassignForm>(key: K, value: ReassignForm[K]) {
    setReassign((current) => ({ ...current, [key]: value }));
  }

  function updateRelease<K extends keyof ReleaseForm>(key: K, value: ReleaseForm[K]) {
    setRelease((current) => ({ ...current, [key]: value }));
  }

  function updateDeclare<K extends keyof DeclareForm>(key: K, value: DeclareForm[K]) {
    setDeclareForm((current) => ({ ...current, [key]: value }));
  }

  const reassignReasons = codesFor(reasonCodes, "REASSIGN");
  const extendReasons = codesFor(reasonCodes, "EXTEND");
  const releaseReasons = codesFor(reasonCodes, "RELEASE");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
  }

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
                Create reservation
              </h1>
            </div>
          </div>
        </header>

        <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_40%,white)] px-3 py-2 sm:px-5">
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`shrink-0 rounded-xl px-3 py-2 text-[13px] font-semibold transition-all ${
                  active
                    ? "bg-white text-[var(--sidebar-text)] shadow-sm ring-1 ring-[color:var(--chrome-border)]/80"
                    : "text-[var(--chrome-muted)] hover:bg-white/50 hover:text-[var(--sidebar-text)]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={onSubmit}>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {error ? (
              <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
            ) : null}

            {tab === "queue" ? (
              <div className="space-y-5">
                {queue.map((row, index) => (
                  <div
                    key={row.id}
                    className={
                      queue.length > 1
                        ? "rounded-xl border border-[color:var(--enterprise-border)] bg-white/70 p-4"
                        : undefined
                    }
                  >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {QUEUE_FIELDS.map((field) => (
                        <Field key={field.key} label={field.label}>
                          <input
                            className={fieldClass}
                            value={row[field.key]}
                            onChange={(event) => updateQueue(index, field.key, event.target.value)}
                            placeholder={field.placeholder}
                          />
                        </Field>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {tab === "strip" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {STRIP_FIELDS.map((field) => (
                  <Field key={field.key} label={field.label}>
                    <input
                      className={fieldClass}
                      value={strip[field.key]}
                      onChange={(event) => updateStrip(field.key, event.target.value)}
                      placeholder={field.placeholder}
                    />
                  </Field>
                ))}
              </div>
            ) : null}

            {tab === "filter" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Status">
                  <select
                    className={fieldClass}
                    value={filter.status}
                    onChange={(event) => updateFilter("status", event.target.value)}
                  >
                    <option value="">Select status</option>
                    {STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Outcome">
                  <select
                    className={fieldClass}
                    value={filter.outcome}
                    onChange={(event) => updateFilter("outcome", event.target.value)}
                  >
                    <option value="">Select outcome</option>
                    {OUTCOMES.map((outcome) => (
                      <option key={outcome} value={outcome}>
                        {outcome}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Terminal">
                  {terminals.length ? (
                    <select
                      className={fieldClass}
                      value={filter.terminal}
                      onChange={(event) => updateFilter("terminal", event.target.value)}
                    >
                      <option value="">Select terminal</option>
                      {terminals.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className={fieldClass}
                      value={filter.terminal}
                      onChange={(event) => updateFilter("terminal", event.target.value)}
                      placeholder="Enter terminal"
                    />
                  )}
                </Field>
                <Field label="Product">
                  {products.length ? (
                    <select
                      className={fieldClass}
                      value={filter.product}
                      onChange={(event) => updateFilter("product", event.target.value)}
                    >
                      <option value="">Select product</option>
                      {products.map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className={fieldClass}
                      value={filter.product}
                      onChange={(event) => updateFilter("product", event.target.value)}
                      placeholder="Enter product"
                    />
                  )}
                </Field>
                <Field label="Reserve date">
                  <input
                    className={fieldClass}
                    type="date"
                    value={filter.reserveDate}
                    onChange={(event) => updateFilter("reserveDate", event.target.value)}
                  />
                </Field>
                <Field label="Expiring before">
                  <input
                    className={fieldClass}
                    type="date"
                    value={filter.expiringBefore}
                    onChange={(event) => updateFilter("expiringBefore", event.target.value)}
                  />
                </Field>
              </div>
            ) : null}

            {tab === "detail" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Order">
                  <input
                    className={fieldClass}
                    value={detail.order}
                    onChange={(event) => updateDetail("order", event.target.value)}
                    placeholder="Enter order"
                  />
                </Field>
                <Field label="Customer">
                  <input
                    className={fieldClass}
                    value={detail.customer}
                    onChange={(event) => updateDetail("customer", event.target.value)}
                    placeholder="Enter customer"
                  />
                </Field>
                <Field label="Ship-to">
                  <input
                    className={fieldClass}
                    value={detail.shipTo}
                    onChange={(event) => updateDetail("shipTo", event.target.value)}
                    placeholder="Enter ship-to"
                  />
                </Field>
                <Field label="Requested">
                  <input
                    className={fieldClass}
                    value={detail.requested}
                    onChange={(event) => updateDetail("requested", event.target.value)}
                    placeholder="Enter requested"
                  />
                </Field>
                <Field label="Qualified">
                  <input
                    className={fieldClass}
                    value={detail.qualified}
                    onChange={(event) => updateDetail("qualified", event.target.value)}
                    placeholder="Enter qualified"
                  />
                </Field>
                <Field label="Due date">
                  <input
                    className={fieldClass}
                    type="date"
                    value={detail.dueDate}
                    onChange={(event) => updateDetail("dueDate", event.target.value)}
                  />
                </Field>
                <Field label="Terminal">
                  <input
                    className={fieldClass}
                    value={detail.terminal}
                    onChange={(event) => updateDetail("terminal", event.target.value)}
                    placeholder="Enter terminal"
                  />
                </Field>
                <Field label="Racks">
                  <input
                    className={fieldClass}
                    value={detail.racks}
                    onChange={(event) => updateDetail("racks", event.target.value)}
                    placeholder="Enter racks"
                  />
                </Field>
                <Field label="Bays">
                  <input
                    className={fieldClass}
                    value={detail.bays}
                    onChange={(event) => updateDetail("bays", event.target.value)}
                    placeholder="Enter bays"
                  />
                </Field>
                <Field label="Operating day">
                  <input
                    className={fieldClass}
                    value={detail.operatingDay}
                    onChange={(event) => updateDetail("operatingDay", event.target.value)}
                    placeholder="Enter operating day"
                  />
                </Field>
                <Field label="PESO licence">
                  <input
                    className={fieldClass}
                    value={detail.pesoLicence}
                    onChange={(event) => updateDetail("pesoLicence", event.target.value)}
                    placeholder="Enter PESO licence"
                  />
                </Field>
                <Field label="Candidate set" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={detail.candidateSet}
                    onChange={(event) => updateDetail("candidateSet", event.target.value)}
                    placeholder="Enter candidate set"
                  />
                </Field>
                <Field label="Event list" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={detail.eventList}
                    onChange={(event) => updateDetail("eventList", event.target.value)}
                    placeholder="Enter event list"
                  />
                </Field>
              </div>
            ) : null}

            {tab === "reassign" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Target terminal">
                  {terminals.length ? (
                    <select
                      className={fieldClass}
                      value={reassign.targetTerminal}
                      onChange={(event) => updateReassign("targetTerminal", event.target.value)}
                    >
                      <option value="">Select target terminal</option>
                      {terminals.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className={fieldClass}
                      value={reassign.targetTerminal}
                      onChange={(event) => updateReassign("targetTerminal", event.target.value)}
                      placeholder="Enter target terminal"
                    />
                  )}
                </Field>
                <Field label="Reason code">
                  <select
                    className={fieldClass}
                    value={reassign.reasonCode}
                    onChange={(event) => updateReassign("reasonCode", event.target.value)}
                  >
                    <option value="">Select reason code</option>
                    {reassignReasons.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Grounds" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={reassign.grounds}
                    onChange={(event) => updateReassign("grounds", event.target.value)}
                    placeholder="Enter grounds"
                  />
                </Field>
                <Field label="Reference">
                  <input
                    className={fieldClass}
                    value={reassign.reference}
                    onChange={(event) => updateReassign("reference", event.target.value)}
                    placeholder="Enter reference"
                  />
                </Field>
                <Field label="New expiry">
                  <input
                    className={fieldClass}
                    type="datetime-local"
                    value={reassign.newExpiry}
                    onChange={(event) => updateReassign("newExpiry", event.target.value)}
                  />
                </Field>
                <Field label="Reason code">
                  <select
                    className={fieldClass}
                    value={reassign.extendReasonCode}
                    onChange={(event) => updateReassign("extendReasonCode", event.target.value)}
                  >
                    <option value="">Select reason code</option>
                    {extendReasons.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Grounds" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={reassign.extendGrounds}
                    onChange={(event) => updateReassign("extendGrounds", event.target.value)}
                    placeholder="Enter grounds"
                  />
                </Field>
                <Field label="Reference">
                  <input
                    className={fieldClass}
                    value={reassign.extendReference}
                    onChange={(event) => updateReassign("extendReference", event.target.value)}
                    placeholder="Enter reference"
                  />
                </Field>
              </div>
            ) : null}

            {tab === "release" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Reason code">
                  <select
                    className={fieldClass}
                    value={release.reasonCode}
                    onChange={(event) => updateRelease("reasonCode", event.target.value)}
                  >
                    <option value="">Select reason code</option>
                    {releaseReasons.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Grounds" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={release.grounds}
                    onChange={(event) => updateRelease("grounds", event.target.value)}
                    placeholder="Enter grounds"
                  />
                </Field>
                <Field label="Reference">
                  <input
                    className={fieldClass}
                    value={release.reference}
                    onChange={(event) => updateRelease("reference", event.target.value)}
                    placeholder="Enter reference"
                  />
                </Field>
              </div>
            ) : null}

            {tab === "declare" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Declared quantity">
                  <input
                    className={fieldClass}
                    value={declareForm.declaredQuantity}
                    onChange={(event) => updateDeclare("declaredQuantity", event.target.value)}
                    placeholder="Enter declared quantity"
                  />
                </Field>
                <Field label="Current revision">
                  <input
                    className={fieldClass}
                    value={declareForm.currentRevision}
                    onChange={(event) => updateDeclare("currentRevision", event.target.value)}
                    placeholder="Enter current revision"
                  />
                </Field>
              </div>
            ) : null}
          </div>
          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_42%,white)] px-5 py-3 sm:px-6">
            <a href={LIST_HREF} className="app-btn-secondary">
              Back
            </a>
            <button type="submit" className="app-btn-primary">
              Create
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
