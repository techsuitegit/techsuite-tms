"use client";

import { ArrowLeft } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { listDrivers } from "@/app/ui-services/ui-api-linkservice/drivers";
import { listShippingPoints } from "@/app/ui-services/ui-api-linkservice/shipping-points";
import { listVehicles } from "@/app/ui-services/ui-api-linkservice/vehicles";

const LIST_HREF = "/tms/planner-command";
const fieldClass = "app-auth-field px-3 py-2.5 text-sm";

const TABS = [
  { id: "plan-bar", label: "Plan bar" },
  { id: "pool", label: "Pool" },
  { id: "map", label: "Map" },
  { id: "route-card", label: "Route card" },
  { id: "allocation", label: "Allocation" },
  { id: "source", label: "Source" },
  { id: "confirm", label: "Confirm" },
  { id: "override", label: "Override" },
  { id: "compare", label: "Compare" },
  { id: "discard", label: "Discard" },
] as const;

type TabId = (typeof TABS)[number]["id"];

type Option = { id: string; label: string };

type PlanBarForm = {
  livePlan: string;
  scenario: string;
  forkScenario: string;
  undoRedo: string;
  autoPlan: string;
  clear: string;
};

type PoolForm = {
  stop: string;
  filter: string;
};

type MapForm = {
  stop: string;
  filter: string;
};

type RouteCardForm = {
  status: string;
  metrics: string;
  utilisationBar: string;
  vehicle: string;
  driver: string;
  stop: string;
  violation: string;
};

type AllocationForm = {
  vehicleOption: string;
  driverOption: string;
};

type SourceForm = {
  terminalOption: string;
};

type ConfirmForm = {
  whatThisDoes: string;
};

type OverrideForm = {
  reasonCode: string;
  grounds: string;
  reference: string;
  raisedBy: string;
};

type CompareForm = {
  measureRow: string;
};

type DiscardForm = {
  reason: string;
};

const EMPTY_PLAN_BAR: PlanBarForm = {
  livePlan: "PL-11",
  scenario: "Base scenario",
  forkScenario: "Ready to fork",
  undoRedo: "Undo available",
  autoPlan: "Ready",
  clear: "Ready",
};
const EMPTY_POOL: PoolForm = { stop: "", filter: "" };
const EMPTY_MAP: MapForm = { stop: "", filter: "" };
const EMPTY_ROUTE_CARD: RouteCardForm = {
  status: "",
  metrics: "",
  utilisationBar: "",
  vehicle: "",
  driver: "",
  stop: "",
  violation: "",
};
const EMPTY_ALLOCATION: AllocationForm = { vehicleOption: "", driverOption: "" };
const EMPTY_SOURCE: SourceForm = { terminalOption: "" };
const EMPTY_CONFIRM: ConfirmForm = { whatThisDoes: "" };
const EMPTY_OVERRIDE: OverrideForm = { reasonCode: "", grounds: "", reference: "", raisedBy: "" };
const EMPTY_COMPARE: CompareForm = { measureRow: "" };
const EMPTY_DISCARD: DiscardForm = { reason: "" };

const ROUTE_CARD_ACTIONS = ["Re-sequence", "Split", "Source", "Depart", "Confirm", "Delete"] as const;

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

function PlanBarBox({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="rounded-xl border border-[color:var(--enterprise-border)] bg-white/80 px-4 py-3 shadow-sm">
      <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--chrome-muted)]">
        {label}
      </span>
      <input
        className={`${fieldClass} w-full`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function OptionField({
  label,
  value,
  options,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  options: Option[];
  placeholder: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      {options.length ? (
        <select className={fieldClass} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">{placeholder}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          className={fieldClass}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder.replace(/^Select /, "Enter ")}
        />
      )}
    </Field>
  );
}

export function PlannerCommandFormPage() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("plan-bar");
  const [planBar, setPlanBar] = useState<PlanBarForm>(EMPTY_PLAN_BAR);
  const [pool, setPool] = useState<PoolForm>(EMPTY_POOL);
  const [map, setMap] = useState<MapForm>(EMPTY_MAP);
  const [routeCard, setRouteCard] = useState<RouteCardForm>(EMPTY_ROUTE_CARD);
  const [allocation, setAllocation] = useState<AllocationForm>(EMPTY_ALLOCATION);
  const [source, setSource] = useState<SourceForm>(EMPTY_SOURCE);
  const [confirm, setConfirm] = useState<ConfirmForm>(EMPTY_CONFIRM);
  const [override, setOverride] = useState<OverrideForm>(EMPTY_OVERRIDE);
  const [compare, setCompare] = useState<CompareForm>(EMPTY_COMPARE);
  const [discard, setDiscard] = useState<DiscardForm>(EMPTY_DISCARD);
  const [vehicles, setVehicles] = useState<Option[]>([]);
  const [drivers, setDrivers] = useState<Option[]>([]);
  const [terminals, setTerminals] = useState<Option[]>([]);

  useEffect(() => {
    if (!hasHydrated || !accessToken) return;
    let cancelled = false;
    void Promise.all([
      listVehicles(accessToken).catch(() => []),
      listDrivers(accessToken).catch(() => []),
      listShippingPoints(accessToken).catch(() => []),
    ]).then(([vehicleRows, driverRows, terminalRows]) => {
      if (cancelled) return;
      setVehicles(
        vehicleRows.map((item) => ({
          id: item.id,
          label: item.plate || item.code || item.id,
        })),
      );
      setDrivers(
        driverRows.map((item) => ({
          id: item.id,
          label: item.name || item.code || item.id,
        })),
      );
      setTerminals(
        terminalRows.map((item) => ({
          id: item.id,
          label: item.name || item.code || item.id,
        })),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
  }

  const utilisationValue = Number.parseFloat(routeCard.utilisationBar);
  const utilisationWidth = Number.isFinite(utilisationValue)
    ? Math.max(0, Math.min(100, utilisationValue))
    : 0;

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
                TMS · Planner Command
              </p>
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
          <div className="min-h-0 flex-1 overflow-auto px-5 py-5 sm:px-6">
            {tab === "plan-bar" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <PlanBarBox
                  label="Live plan"
                  value={planBar.livePlan}
                  onChange={(value) => setPlanBar((current) => ({ ...current, livePlan: value }))}
                />
                <PlanBarBox
                  label="Scenario"
                  value={planBar.scenario}
                  onChange={(value) => setPlanBar((current) => ({ ...current, scenario: value }))}
                />
                <PlanBarBox
                  label="Fork scenario"
                  value={planBar.forkScenario}
                  onChange={(value) => setPlanBar((current) => ({ ...current, forkScenario: value }))}
                />
                <PlanBarBox
                  label="Undo / Redo"
                  value={planBar.undoRedo}
                  onChange={(value) => setPlanBar((current) => ({ ...current, undoRedo: value }))}
                />
                <PlanBarBox
                  label="Auto-plan"
                  value={planBar.autoPlan}
                  onChange={(value) => setPlanBar((current) => ({ ...current, autoPlan: value }))}
                />
                <PlanBarBox
                  label="Clear"
                  value={planBar.clear}
                  onChange={(value) => setPlanBar((current) => ({ ...current, clear: value }))}
                />
              </div>
            ) : null}

            {tab === "pool" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Stop">
                  <input
                    className={fieldClass}
                    value={pool.stop}
                    onChange={(event) => setPool((current) => ({ ...current, stop: event.target.value }))}
                    placeholder="Enter stop"
                  />
                </Field>
                <Field label="Filter">
                  <input
                    className={fieldClass}
                    value={pool.filter}
                    onChange={(event) => setPool((current) => ({ ...current, filter: event.target.value }))}
                    placeholder="Enter filter"
                  />
                </Field>
              </div>
            ) : null}

            {tab === "map" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Stop">
                  <input
                    className={fieldClass}
                    value={map.stop}
                    onChange={(event) => setMap((current) => ({ ...current, stop: event.target.value }))}
                    placeholder="Enter stop"
                  />
                </Field>
                <Field label="Filter">
                  <input
                    className={fieldClass}
                    value={map.filter}
                    onChange={(event) => setMap((current) => ({ ...current, filter: event.target.value }))}
                    placeholder="Enter filter"
                  />
                </Field>
              </div>
            ) : null}

            {tab === "route-card" ? (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Status">
                    <input
                      className={fieldClass}
                      value={routeCard.status}
                      onChange={(event) => setRouteCard((current) => ({ ...current, status: event.target.value }))}
                      placeholder="Enter status"
                    />
                  </Field>
                  <Field label="Metrics" wide>
                    <textarea
                      className={`${fieldClass} min-h-[88px] resize-y`}
                      value={routeCard.metrics}
                      onChange={(event) => setRouteCard((current) => ({ ...current, metrics: event.target.value }))}
                      placeholder="Enter metrics"
                    />
                  </Field>
                  <Field label="Utilisation bar" wide>
                    <input
                      className={fieldClass}
                      value={routeCard.utilisationBar}
                      onChange={(event) =>
                        setRouteCard((current) => ({ ...current, utilisationBar: event.target.value }))
                      }
                      placeholder="Enter utilisation bar"
                    />
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--chrome-from)_70%,white)]">
                      <div
                        className="h-full rounded-full bg-[var(--primary)]"
                        style={{ width: `${utilisationWidth}%` }}
                      />
                    </div>
                  </Field>
                  <OptionField
                    label="Vehicle"
                    value={routeCard.vehicle}
                    options={vehicles}
                    placeholder="Select vehicle"
                    onChange={(value) => setRouteCard((current) => ({ ...current, vehicle: value }))}
                  />
                  <OptionField
                    label="Driver"
                    value={routeCard.driver}
                    options={drivers}
                    placeholder="Select driver"
                    onChange={(value) => setRouteCard((current) => ({ ...current, driver: value }))}
                  />
                  <Field label="Stop">
                    <input
                      className={fieldClass}
                      value={routeCard.stop}
                      onChange={(event) => setRouteCard((current) => ({ ...current, stop: event.target.value }))}
                      placeholder="Enter stop"
                    />
                  </Field>
                  <Field label="Violation">
                    <input
                      className={fieldClass}
                      value={routeCard.violation}
                      onChange={(event) => setRouteCard((current) => ({ ...current, violation: event.target.value }))}
                      placeholder="Enter violation"
                    />
                  </Field>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ROUTE_CARD_ACTIONS.map((action) => (
                    <button key={action} type="button" className="app-btn-secondary">
                      {action}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {tab === "allocation" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <OptionField
                  label="Vehicle option"
                  value={allocation.vehicleOption}
                  options={vehicles}
                  placeholder="Select vehicle option"
                  onChange={(value) => setAllocation((current) => ({ ...current, vehicleOption: value }))}
                />
                <OptionField
                  label="Driver option"
                  value={allocation.driverOption}
                  options={drivers}
                  placeholder="Select driver option"
                  onChange={(value) => setAllocation((current) => ({ ...current, driverOption: value }))}
                />
              </div>
            ) : null}

            {tab === "source" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <OptionField
                  label="Terminal option"
                  value={source.terminalOption}
                  options={terminals}
                  placeholder="Select terminal option"
                  onChange={(value) => setSource({ terminalOption: value })}
                />
              </div>
            ) : null}

            {tab === "confirm" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="What this does" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={confirm.whatThisDoes}
                    onChange={(event) => setConfirm({ whatThisDoes: event.target.value })}
                    placeholder="Enter what this does"
                  />
                </Field>
              </div>
            ) : null}

            {tab === "override" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Reason code">
                  <input
                    className={fieldClass}
                    value={override.reasonCode}
                    onChange={(event) => setOverride((current) => ({ ...current, reasonCode: event.target.value }))}
                    placeholder="Enter reason code"
                  />
                </Field>
                <Field label="Grounds" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={override.grounds}
                    onChange={(event) => setOverride((current) => ({ ...current, grounds: event.target.value }))}
                    placeholder="Enter grounds"
                  />
                </Field>
                <Field label="Reference">
                  <input
                    className={fieldClass}
                    value={override.reference}
                    onChange={(event) => setOverride((current) => ({ ...current, reference: event.target.value }))}
                    placeholder="Enter reference"
                  />
                </Field>
                <Field label="Raised by">
                  <input
                    className={fieldClass}
                    value={override.raisedBy}
                    onChange={(event) => setOverride((current) => ({ ...current, raisedBy: event.target.value }))}
                    placeholder="Enter raised by"
                  />
                </Field>
              </div>
            ) : null}

            {tab === "compare" ? (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Measure row" wide>
                    <input
                      className={fieldClass}
                      value={compare.measureRow}
                      onChange={(event) => setCompare({ measureRow: event.target.value })}
                      placeholder="Enter measure row"
                    />
                  </Field>
                </div>
                <button type="button" className="app-btn-secondary">
                  Promote
                </button>
              </div>
            ) : null}

            {tab === "discard" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Reason" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={discard.reason}
                    onChange={(event) => setDiscard({ reason: event.target.value })}
                    placeholder="Enter reason"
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
