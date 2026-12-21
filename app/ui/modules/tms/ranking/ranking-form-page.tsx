"use client";

import { ArrowLeft } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import {
  listPublishedDivisions,
  type DivisionRecord,
} from "@/app/ui-services/ui-api-linkservice/divisions";
import { listMaterials } from "@/app/ui-services/ui-api-linkservice/materials";
import {
  fetchRankingQueue,
  fetchRankingWeightSet,
  fetchRankingWeightSets,
  type RankingQueueItem,
} from "@/app/ui-services/ui-api-linkservice/ranking";

const LIST_HREF = "/operations/ranking";
const fieldClass = "app-auth-field px-3 py-2.5 text-sm";
const ORDERING_STRATEGIES = ["ADDITIVE", "BAND_THEN_SCORE"];
const RISK_BANDS = ["critical", "high", "medium", "low"];
const DELIVERY_MODES = ["FORECAST", "MONITOR", "SCHEDULED", "WILL_CALL"];

const TABS = [
  { id: "kpi", label: "KPI" },
  { id: "model", label: "Model" },
  { id: "queue", label: "Queue" },
  { id: "filter", label: "Filter" },
  { id: "reorder", label: "Reorder" },
] as const;

type TabId = (typeof TABS)[number]["id"];

type KpiForm = {
  qualifiedOrders: string;
  fleetCapacityToday: string;
  demand: string;
  topRanked: string;
};

type ModelForm = {
  name: string;
  weight: string;
  caption: string;
  zeroAt: string;
  versionInForce: string;
  orderingStrategy: string;
};

type QueueRowForm = {
  id: string;
  order: string;
  customer: string;
  product: string;
  quantity: string;
  cover: string;
  breakdown: string;
  classSource: string;
  score: string;
  rankSource: string;
};

type FilterForm = {
  division: string;
  riskBand: string;
  product: string;
  mode: string;
  dueBefore: string;
};

type ReorderForm = {
  grounds: string;
  reference: string;
  moveToPosition: string;
};

const QUEUE_COLUMNS: { key: keyof Omit<QueueRowForm, "id">; label: string; placeholder: string }[] = [
  { key: "order", label: "Order", placeholder: "Enter order" },
  { key: "customer", label: "Customer", placeholder: "Enter customer" },
  { key: "product", label: "Product", placeholder: "Enter product" },
  { key: "quantity", label: "Quantity", placeholder: "Enter quantity" },
  { key: "cover", label: "Cover", placeholder: "Enter cover" },
  { key: "breakdown", label: "Risk / Value / Size / Class / Window", placeholder: "Risk / Value / Size / Class / Window" },
  { key: "classSource", label: "Class source", placeholder: "Enter class source" },
  { key: "score", label: "Score", placeholder: "Enter score" },
  { key: "rankSource", label: "Rank source", placeholder: "Enter rank source" },
];

const EMPTY_QUEUE_ROW: QueueRowForm = {
  id: "queue-1",
  order: "",
  customer: "",
  product: "",
  quantity: "",
  cover: "",
  breakdown: "",
  classSource: "",
  score: "",
  rankSource: "",
};

const EMPTY_FILTER: FilterForm = {
  division: "",
  riskBand: "",
  product: "",
  mode: "",
  dueBefore: "",
};

const EMPTY_REORDER: ReorderForm = {
  grounds: "",
  reference: "",
  moveToPosition: "",
};

function breakdownLabel(item: RankingQueueItem) {
  const parts = [item.riskScore, item.valueScore, item.sizeScore, item.classScore, item.windowScore].map((value) =>
    value === "" || value == null ? "" : String(value),
  );
  return parts.every((value) => value === "") ? "" : parts.join(" / ");
}

function queueRowFromItem(item: RankingQueueItem, index: number): QueueRowForm {
  return {
    id: item.orderId || `queue-${index + 1}`,
    order: item.orderNo,
    customer: item.customerName || item.customerCode,
    product: item.materialCode,
    quantity: item.qualifiedQty === "" || item.qualifiedQty == null ? "" : String(item.qualifiedQty),
    cover: item.runOutDays === "" || item.runOutDays == null ? "" : String(item.runOutDays),
    breakdown: breakdownLabel(item),
    classSource: item.classSource,
    score: item.totalScore === "" || item.totalScore == null ? "" : String(item.totalScore),
    rankSource: item.rankSource,
  };
}

const EMPTY_KPI: KpiForm = {
  qualifiedOrders: "",
  fleetCapacityToday: "",
  demand: "",
  topRanked: "",
};

const EMPTY_MODEL: ModelForm = {
  name: "",
  weight: "",
  caption: "",
  zeroAt: "",
  versionInForce: "",
  orderingStrategy: "",
};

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

function KpiBox({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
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
        placeholder={placeholder}
      />
    </label>
  );
}

export function RankingFormPage() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("kpi");
  const [kpi, setKpi] = useState<KpiForm>(EMPTY_KPI);
  const [model, setModel] = useState<ModelForm>(EMPTY_MODEL);
  const [queue, setQueue] = useState<QueueRowForm[]>([EMPTY_QUEUE_ROW]);
  const [filter, setFilter] = useState<FilterForm>(EMPTY_FILTER);
  const [reorder, setReorder] = useState<ReorderForm>(EMPTY_REORDER);
  const [divisions, setDivisions] = useState<DivisionRecord[]>([]);
  const [products, setProducts] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasHydrated || !accessToken) return;
    let cancelled = false;
    void fetchRankingQueue(accessToken)
      .then((result) => {
        if (cancelled) return;
        const top = result.items[0];
        const demand = result.kpis.totalDemand
          ? `${result.kpis.totalDemand}${result.kpis.totalDemandUomCode ? ` ${result.kpis.totalDemandUomCode}` : ""}`
          : "";
        setKpi({
          qualifiedOrders: String(result.kpis.poolSize || result.total || ""),
          fleetCapacityToday: result.kpis.fleetCapacityIndicator || "",
          demand,
          topRanked: top ? `${top.rankPosition}. ${top.orderNo}` : "",
        });
        setQueue(result.items.length ? result.items.map(queueRowFromItem) : [EMPTY_QUEUE_ROW]);
        const queueProducts = [...new Set(result.items.map((item) => item.materialCode).filter(Boolean))];
        if (queueProducts.length) {
          setProducts((current) => [...new Set([...current, ...queueProducts])]);
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load ranking KPI.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated]);

  useEffect(() => {
    if (!hasHydrated || !accessToken) return;
    let cancelled = false;
    void fetchRankingWeightSets(accessToken)
      .then(async (sets) => {
        if (cancelled) return;
        const published = sets.find((item) => item.status.toUpperCase() === "PUBLISHED") ?? sets[0];
        if (!published) return;
        const detail = published.components.length
          ? published
          : await fetchRankingWeightSet(accessToken, published.id);
        if (cancelled) return;
        const first = detail.components[0];
        const zeroAtComponent = detail.components.find((component) => component.zeroAtDays != null);
        setModel({
          name: detail.name,
          weight: first ? String(first.weightMax ?? "") : String(detail.totalWeightCheck ?? ""),
          caption: first?.caption ?? "",
          zeroAt: zeroAtComponent?.zeroAtDays == null ? "" : String(zeroAtComponent.zeroAtDays),
          versionInForce: String(detail.versionNo ?? ""),
          orderingStrategy: detail.orderingStrategy,
        });
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load ranking model.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated]);

  useEffect(() => {
    if (!hasHydrated || !accessToken) return;
    let cancelled = false;
    void listPublishedDivisions(accessToken)
      .then((items) => {
        if (!cancelled) setDivisions(items);
      })
      .catch(() => {
        if (!cancelled) setDivisions([]);
      });
    void listMaterials(accessToken)
      .then((items) => {
        if (cancelled) return;
        const codes = items.map((item) => item.code).filter(Boolean);
        setProducts((current) => [...new Set([...codes, ...current])]);
      })
      .catch(() => {
        if (!cancelled) setProducts((current) => current);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated]);

  function updateKpi<K extends keyof KpiForm>(key: K, value: KpiForm[K]) {
    setKpi((current) => ({ ...current, [key]: value }));
  }

  function updateModel<K extends keyof ModelForm>(key: K, value: ModelForm[K]) {
    setModel((current) => ({ ...current, [key]: value }));
  }

  function updateQueue(index: number, key: keyof Omit<QueueRowForm, "id">, value: string) {
    setQueue((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)),
    );
  }

  function updateFilter<K extends keyof FilterForm>(key: K, value: FilterForm[K]) {
    setFilter((current) => ({ ...current, [key]: value }));
  }

  function updateReorder<K extends keyof ReorderForm>(key: K, value: ReorderForm[K]) {
    setReorder((current) => ({ ...current, [key]: value }));
  }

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
                TMS · Ranking and Prioritisation
              </p>
              <h1 className="mt-0.5 font-[family-name:var(--font-cormorant)] text-xl font-bold tracking-tight text-[var(--sidebar-text)]">
                Create ranking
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

            {tab === "kpi" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <KpiBox
                  label="Qualified orders"
                  value={kpi.qualifiedOrders}
                  onChange={(value) => updateKpi("qualifiedOrders", value)}
                  placeholder="Enter qualified orders"
                />
                <KpiBox
                  label="Fleet capacity today"
                  value={kpi.fleetCapacityToday}
                  onChange={(value) => updateKpi("fleetCapacityToday", value)}
                  placeholder="Enter fleet capacity today"
                />
                <KpiBox
                  label="Demand"
                  value={kpi.demand}
                  onChange={(value) => updateKpi("demand", value)}
                  placeholder="Enter demand"
                />
                <KpiBox
                  label="Top-ranked"
                  value={kpi.topRanked}
                  onChange={(value) => updateKpi("topRanked", value)}
                  placeholder="Enter top-ranked order"
                />
              </div>
            ) : null}

            {tab === "model" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Name">
                  <input
                    className={fieldClass}
                    value={model.name}
                    onChange={(event) => updateModel("name", event.target.value)}
                    placeholder="Enter name"
                  />
                </Field>
                <Field label="Weight">
                  <input
                    className={fieldClass}
                    value={model.weight}
                    onChange={(event) => updateModel("weight", event.target.value)}
                    placeholder="Enter weight"
                  />
                </Field>
                <Field label="Caption">
                  <input
                    className={fieldClass}
                    value={model.caption}
                    onChange={(event) => updateModel("caption", event.target.value)}
                    placeholder="Enter caption"
                  />
                </Field>
                <Field label="Zero at">
                  <input
                    className={fieldClass}
                    value={model.zeroAt}
                    onChange={(event) => updateModel("zeroAt", event.target.value)}
                    placeholder="Enter zero at"
                  />
                </Field>
                <Field label="Version in force">
                  <input
                    className={fieldClass}
                    value={model.versionInForce}
                    onChange={(event) => updateModel("versionInForce", event.target.value)}
                    placeholder="Enter version in force"
                  />
                </Field>
                <Field label="Ordering strategy">
                  <select
                    className={fieldClass}
                    value={model.orderingStrategy}
                    onChange={(event) => updateModel("orderingStrategy", event.target.value)}
                  >
                    <option value="">Select ordering strategy</option>
                    {ORDERING_STRATEGIES.map((strategy) => (
                      <option key={strategy} value={strategy}>
                        {strategy}
                      </option>
                    ))}
                    {model.orderingStrategy && !ORDERING_STRATEGIES.includes(model.orderingStrategy) ? (
                      <option value={model.orderingStrategy}>{model.orderingStrategy}</option>
                    ) : null}
                  </select>
                </Field>
              </div>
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
                      {QUEUE_COLUMNS.map((column) => (
                        <Field
                          key={column.key}
                          label={column.label}
                          wide={column.key === "breakdown"}
                        >
                          <input
                            className={fieldClass}
                            value={row[column.key]}
                            onChange={(event) => updateQueue(index, column.key, event.target.value)}
                            placeholder={column.placeholder}
                          />
                        </Field>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {tab === "filter" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Division">
                  {divisions.length ? (
                    <select
                      className={fieldClass}
                      value={filter.division}
                      onChange={(event) => updateFilter("division", event.target.value)}
                    >
                      <option value="">Select division</option>
                      {divisions.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className={fieldClass}
                      value={filter.division}
                      onChange={(event) => updateFilter("division", event.target.value)}
                      placeholder="Enter division"
                    />
                  )}
                </Field>
                <Field label="Risk band">
                  <select
                    className={fieldClass}
                    value={filter.riskBand}
                    onChange={(event) => updateFilter("riskBand", event.target.value)}
                  >
                    <option value="">Select risk band</option>
                    {RISK_BANDS.map((band) => (
                      <option key={band} value={band}>
                        {band}
                      </option>
                    ))}
                  </select>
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
                <Field label="Mode">
                  <select
                    className={fieldClass}
                    value={filter.mode}
                    onChange={(event) => updateFilter("mode", event.target.value)}
                  >
                    <option value="">Select mode</option>
                    {DELIVERY_MODES.map((mode) => (
                      <option key={mode} value={mode}>
                        {mode}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Due before">
                  <input
                    className={fieldClass}
                    type="date"
                    value={filter.dueBefore}
                    onChange={(event) => updateFilter("dueBefore", event.target.value)}
                  />
                </Field>
              </div>
            ) : null}

            {tab === "reorder" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Grounds" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={reorder.grounds}
                    onChange={(event) => updateReorder("grounds", event.target.value)}
                    placeholder="Enter grounds"
                  />
                </Field>
                <Field label="Reference">
                  <input
                    className={fieldClass}
                    value={reorder.reference}
                    onChange={(event) => updateReorder("reference", event.target.value)}
                    placeholder="Enter reference"
                  />
                </Field>
                <Field label="Move to position">
                  <input
                    className={fieldClass}
                    inputMode="numeric"
                    value={reorder.moveToPosition}
                    onChange={(event) => updateReorder("moveToPosition", event.target.value)}
                    placeholder="Enter position"
                  />
                </Field>
              </div>
            ) : null}
          </div>
          <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-[color:var(--enterprise-border)] px-5 py-3 sm:px-6">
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
