"use client";

import { ArrowLeft } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { fetchRankingQueue } from "@/app/ui-services/ui-api-linkservice/ranking";
import { listShippingPoints } from "@/app/ui-services/ui-api-linkservice/shipping-points";
import { listStorageTanks } from "@/app/ui-services/ui-api-linkservice/storage-tanks";
import { listVehicles } from "@/app/ui-services/ui-api-linkservice/vehicles";

const LIST_HREF = "/tms/doorstep-diesel";
const fieldClass = "app-auth-field px-3 py-2.5 text-sm";
const BROWSER_ROW_COUNT = 9;
const YES_NO = ["Yes", "No"];

const TABS = [
  { id: "kpi", label: "KPI" },
  { id: "sites", label: "Sites" },
  { id: "sites-browser", label: "Sites browser" },
  { id: "device-details", label: "Device Details" },
  { id: "site-forms", label: "Site Forms" },
  { id: "site-permits", label: "Site Permits" },
  { id: "reconciliation", label: "Reconciliation" },
] as const;

type TabId = (typeof TABS)[number]["id"];

type KpiForm = {
  registeredSites: string;
  openDemand: string;
  bowserCapacity: string;
  meterCalibration: string;
};

type SiteForm = {
  siteSegmentLocation: string;
  tank: string;
  level: string;
  cover: string;
  reading: string;
};

type BrowserRow = SiteForm & { id: string };

type DeviceForm = {
  verificationHistory: string;
  recordVerification: string;
  adjustmentNote: string;
  sealHistory: string;
  assignmentHistory: string;
};

type SiteFormDetails = {
  segment: string;
  serviceTime: string;
  hoseReach: string;
  accessRoute: string;
  containment: string;
  capacityCheck: string;
  nightAccess: string;
  clearanceHours: string;
  keyholder: string;
  typicalDrop: string;
  dayTank: string;
  fuelledWhileRunning: string;
  safetyRequirementSet: string;
};

type PermitForm = {
  kind: string;
  reference: string;
  issuedBy: string;
  issuedOn: string;
  validTo: string;
  driver: string;
};

type ReconciliationForm = {
  varianceReason: string;
  narrative: string;
};

const EMPTY_KPI: KpiForm = {
  registeredSites: "",
  openDemand: "",
  bowserCapacity: "",
  meterCalibration: "",
};

const EMPTY_SITE: SiteForm = {
  siteSegmentLocation: "",
  tank: "",
  level: "",
  cover: "",
  reading: "",
};

const EMPTY_DEVICE: DeviceForm = {
  verificationHistory: "",
  recordVerification: "",
  adjustmentNote: "",
  sealHistory: "",
  assignmentHistory: "",
};

const EMPTY_SITE_FORM: SiteFormDetails = {
  segment: "",
  serviceTime: "",
  hoseReach: "",
  accessRoute: "",
  containment: "",
  capacityCheck: "",
  nightAccess: "",
  clearanceHours: "",
  keyholder: "",
  typicalDrop: "",
  dayTank: "",
  fuelledWhileRunning: "",
  safetyRequirementSet: "",
};

const EMPTY_PERMIT: PermitForm = {
  kind: "",
  reference: "",
  issuedBy: "",
  issuedOn: "",
  validTo: "",
  driver: "",
};

const EMPTY_RECONCILIATION: ReconciliationForm = {
  varianceReason: "",
  narrative: "",
};

const SITE_FIELDS: { key: keyof SiteForm; label: string; placeholder: string }[] = [
  { key: "siteSegmentLocation", label: "Site / Segment / Location", placeholder: "Enter site / segment / location" },
  { key: "tank", label: "Tank", placeholder: "Enter tank" },
  { key: "level", label: "Level", placeholder: "Enter level" },
  { key: "cover", label: "Cover", placeholder: "Enter cover" },
  { key: "reading", label: "Reading", placeholder: "Enter reading" },
];

function emptyBrowserRows(): BrowserRow[] {
  return Array.from({ length: BROWSER_ROW_COUNT }, (_, index) => ({
    id: `browser-${index + 1}`,
    ...EMPTY_SITE,
  }));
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

export function DoorstepDieselFormPage() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("kpi");
  const [kpi, setKpi] = useState<KpiForm>(EMPTY_KPI);
  const [site, setSite] = useState<SiteForm>(EMPTY_SITE);
  const [browser, setBrowser] = useState<BrowserRow[]>(emptyBrowserRows);
  const [device, setDevice] = useState<DeviceForm>(EMPTY_DEVICE);
  const [siteForm, setSiteForm] = useState<SiteFormDetails>(EMPTY_SITE_FORM);
  const [permit, setPermit] = useState<PermitForm>(EMPTY_PERMIT);
  const [reconciliation, setReconciliation] = useState<ReconciliationForm>(EMPTY_RECONCILIATION);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasHydrated || !accessToken) return;
    let cancelled = false;
    void Promise.all([
      listStorageTanks(accessToken).catch(() => []),
      listShippingPoints(accessToken).catch(() => []),
      listVehicles(accessToken).catch(() => []),
      fetchRankingQueue(accessToken).catch(() => ({ items: [], total: 0 })),
    ]).then(([tanks, shippingPoints, vehicles, ranking]) => {
      if (cancelled) return;
      const pointById = new Map(shippingPoints.map((item) => [item.id, item]));
      const firstTank = tanks[0];
      const firstPoint = firstTank ? pointById.get(firstTank.shippingPointId) : shippingPoints[0];
      const firstVehicle = vehicles[0];
      const siteLabel = (tank: (typeof tanks)[number] | undefined) => {
        if (!tank) return "";
        const point = pointById.get(tank.shippingPointId);
        return [tank.name || tank.code, tank.customerCode, point?.name || point?.address].filter(Boolean).join(" / ");
      };
      setKpi({
        registeredSites: tanks.length ? String(tanks.length) : shippingPoints.length ? String(shippingPoints.length) : "",
        openDemand: ranking.total ? String(ranking.total) : ranking.items.length ? String(ranking.items.length) : "",
        bowserCapacity: firstVehicle?.capacity
          ? `${firstVehicle.capacity}${firstVehicle.capacityUomId ? ` ${firstVehicle.capacityUomId}` : ""}`
          : "",
        meterCalibration: firstTank?.lastCalibration || "",
      });
      setSite({
        siteSegmentLocation: siteLabel(firstTank) || firstPoint?.name || "",
        tank: firstTank?.code || firstTank?.name || "",
        level: firstTank?.capacityL || "",
        cover: firstTank?.reorderL || "",
        reading: firstTank?.gaugeDeviceRef || "",
      });
      setBrowser(
        emptyBrowserRows().map((row, index) => {
          const tank = tanks[index];
          if (!tank) return row;
          return {
            ...row,
            siteSegmentLocation: siteLabel(tank),
            tank: tank.code || tank.name,
            level: tank.capacityL,
            cover: tank.reorderL,
            reading: tank.gaugeDeviceRef,
          };
        }),
      );
      setSiteForm((current) => ({
        ...current,
        dayTank: firstTank?.code || firstTank?.name || "",
        capacityCheck: firstTank?.capacityL || "",
      }));
      setPermit((current) => ({
        ...current,
        validTo: firstPoint?.permitExpiry || "",
        reference: firstPoint?.permitNo || "",
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated]);

  function updateKpi<K extends keyof KpiForm>(key: K, value: KpiForm[K]) {
    setKpi((current) => ({ ...current, [key]: value }));
  }

  function updateSite<K extends keyof SiteForm>(key: K, value: SiteForm[K]) {
    setSite((current) => ({ ...current, [key]: value }));
  }

  function updateBrowser(index: number, key: keyof SiteForm, value: string) {
    setBrowser((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)),
    );
  }

  function updateDevice<K extends keyof DeviceForm>(key: K, value: DeviceForm[K]) {
    setDevice((current) => ({ ...current, [key]: value }));
  }

  function updateSiteForm<K extends keyof SiteFormDetails>(key: K, value: SiteFormDetails[K]) {
    setSiteForm((current) => ({ ...current, [key]: value }));
  }

  function updatePermit<K extends keyof PermitForm>(key: K, value: PermitForm[K]) {
    setPermit((current) => ({ ...current, [key]: value }));
  }

  function updateReconciliation<K extends keyof ReconciliationForm>(key: K, value: ReconciliationForm[K]) {
    setReconciliation((current) => ({ ...current, [key]: value }));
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
                TMS · Doorstep Diesel
              </p>
              <h1 className="mt-0.5 font-[family-name:var(--font-cormorant)] text-xl font-bold tracking-tight text-[var(--sidebar-text)]">
                Create doorstep diesel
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
                  label="Registered sites"
                  value={kpi.registeredSites}
                  onChange={(value) => updateKpi("registeredSites", value)}
                  placeholder="Enter registered sites"
                />
                <KpiBox
                  label="Open demand"
                  value={kpi.openDemand}
                  onChange={(value) => updateKpi("openDemand", value)}
                  placeholder="Enter open demand"
                />
                <KpiBox
                  label="Bowser capacity"
                  value={kpi.bowserCapacity}
                  onChange={(value) => updateKpi("bowserCapacity", value)}
                  placeholder="Enter bowser capacity"
                />
                <KpiBox
                  label="Meter calibration"
                  value={kpi.meterCalibration}
                  onChange={(value) => updateKpi("meterCalibration", value)}
                  placeholder="Enter meter calibration"
                />
              </div>
            ) : null}

            {tab === "sites" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {SITE_FIELDS.map((field) => (
                  <Field
                    key={field.key}
                    label={field.label}
                    wide={field.key === "siteSegmentLocation"}
                  >
                    <input
                      className={fieldClass}
                      value={site[field.key]}
                      onChange={(event) => updateSite(field.key, event.target.value)}
                      placeholder={field.placeholder}
                    />
                  </Field>
                ))}
              </div>
            ) : null}

            {tab === "sites-browser" ? (
              <div className="space-y-5">
                {browser.map((row, index) => (
                  <div
                    key={row.id}
                    className="rounded-xl border border-[color:var(--enterprise-border)] bg-white/70 p-4"
                  >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {SITE_FIELDS.map((field) => (
                        <Field
                          key={field.key}
                          label={field.label}
                          wide={field.key === "siteSegmentLocation"}
                        >
                          <input
                            className={fieldClass}
                            value={row[field.key]}
                            onChange={(event) => updateBrowser(index, field.key, event.target.value)}
                            placeholder={field.placeholder}
                          />
                        </Field>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {tab === "device-details" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Verification history" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={device.verificationHistory}
                    onChange={(event) => updateDevice("verificationHistory", event.target.value)}
                    placeholder="Enter verification history"
                  />
                </Field>
                <Field label="Record verification">
                  <input
                    className={fieldClass}
                    value={device.recordVerification}
                    onChange={(event) => updateDevice("recordVerification", event.target.value)}
                    placeholder="Enter record verification"
                  />
                </Field>
                <Field label="Adjustment note" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={device.adjustmentNote}
                    onChange={(event) => updateDevice("adjustmentNote", event.target.value)}
                    placeholder="Enter adjustment note"
                  />
                </Field>
                <Field label="Seal history" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={device.sealHistory}
                    onChange={(event) => updateDevice("sealHistory", event.target.value)}
                    placeholder="Enter seal history"
                  />
                </Field>
                <Field label="Assignment history" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={device.assignmentHistory}
                    onChange={(event) => updateDevice("assignmentHistory", event.target.value)}
                    placeholder="Enter assignment history"
                  />
                </Field>
              </div>
            ) : null}

            {tab === "site-forms" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Segment">
                  <input
                    className={fieldClass}
                    value={siteForm.segment}
                    onChange={(event) => updateSiteForm("segment", event.target.value)}
                    placeholder="Enter segment"
                  />
                </Field>
                <Field label="Service time">
                  <input
                    className={fieldClass}
                    value={siteForm.serviceTime}
                    onChange={(event) => updateSiteForm("serviceTime", event.target.value)}
                    placeholder="Enter service time"
                  />
                </Field>
                <Field label="Hose reach">
                  <input
                    className={fieldClass}
                    value={siteForm.hoseReach}
                    onChange={(event) => updateSiteForm("hoseReach", event.target.value)}
                    placeholder="Enter hose reach"
                  />
                </Field>
                <Field label="Access route">
                  <input
                    className={fieldClass}
                    value={siteForm.accessRoute}
                    onChange={(event) => updateSiteForm("accessRoute", event.target.value)}
                    placeholder="Enter access route"
                  />
                </Field>
                <Field label="Containment">
                  <input
                    className={fieldClass}
                    value={siteForm.containment}
                    onChange={(event) => updateSiteForm("containment", event.target.value)}
                    placeholder="Enter containment"
                  />
                </Field>
                <Field label="Capacity check">
                  <input
                    className={fieldClass}
                    value={siteForm.capacityCheck}
                    onChange={(event) => updateSiteForm("capacityCheck", event.target.value)}
                    placeholder="Enter capacity check"
                  />
                </Field>
                <Field label="Night access">
                  <select
                    className={fieldClass}
                    value={siteForm.nightAccess}
                    onChange={(event) => updateSiteForm("nightAccess", event.target.value)}
                  >
                    <option value="">Select night access</option>
                    {YES_NO.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Clearance hours">
                  <input
                    className={fieldClass}
                    value={siteForm.clearanceHours}
                    onChange={(event) => updateSiteForm("clearanceHours", event.target.value)}
                    placeholder="Enter clearance hours"
                  />
                </Field>
                <Field label="Keyholder">
                  <input
                    className={fieldClass}
                    value={siteForm.keyholder}
                    onChange={(event) => updateSiteForm("keyholder", event.target.value)}
                    placeholder="Enter keyholder"
                  />
                </Field>
                <Field label="Typical drop">
                  <input
                    className={fieldClass}
                    value={siteForm.typicalDrop}
                    onChange={(event) => updateSiteForm("typicalDrop", event.target.value)}
                    placeholder="Enter typical drop"
                  />
                </Field>
                <Field label="Day tank">
                  <input
                    className={fieldClass}
                    value={siteForm.dayTank}
                    onChange={(event) => updateSiteForm("dayTank", event.target.value)}
                    placeholder="Enter day tank"
                  />
                </Field>
                <Field label="Fuelled while running">
                  <select
                    className={fieldClass}
                    value={siteForm.fuelledWhileRunning}
                    onChange={(event) => updateSiteForm("fuelledWhileRunning", event.target.value)}
                  >
                    <option value="">Select fuelled while running</option>
                    {YES_NO.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Safety requirement set" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={siteForm.safetyRequirementSet}
                    onChange={(event) => updateSiteForm("safetyRequirementSet", event.target.value)}
                    placeholder="Enter safety requirement set"
                  />
                </Field>
              </div>
            ) : null}

            {tab === "site-permits" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Kind">
                  <input
                    className={fieldClass}
                    value={permit.kind}
                    onChange={(event) => updatePermit("kind", event.target.value)}
                    placeholder="Enter kind"
                  />
                </Field>
                <Field label="Reference">
                  <input
                    className={fieldClass}
                    value={permit.reference}
                    onChange={(event) => updatePermit("reference", event.target.value)}
                    placeholder="Enter reference"
                  />
                </Field>
                <Field label="Issued by">
                  <input
                    className={fieldClass}
                    value={permit.issuedBy}
                    onChange={(event) => updatePermit("issuedBy", event.target.value)}
                    placeholder="Enter issued by"
                  />
                </Field>
                <Field label="Issued on">
                  <input
                    className={fieldClass}
                    type="date"
                    value={permit.issuedOn}
                    onChange={(event) => updatePermit("issuedOn", event.target.value)}
                  />
                </Field>
                <Field label="Valid to">
                  <input
                    className={fieldClass}
                    type="date"
                    value={permit.validTo}
                    onChange={(event) => updatePermit("validTo", event.target.value)}
                  />
                </Field>
                <Field label="Driver">
                  <input
                    className={fieldClass}
                    value={permit.driver}
                    onChange={(event) => updatePermit("driver", event.target.value)}
                    placeholder="Enter driver"
                  />
                </Field>
              </div>
            ) : null}

            {tab === "reconciliation" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Variance reason">
                  <input
                    className={fieldClass}
                    value={reconciliation.varianceReason}
                    onChange={(event) => updateReconciliation("varianceReason", event.target.value)}
                    placeholder="Enter variance reason"
                  />
                </Field>
                <Field label="Narrative" wide>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={reconciliation.narrative}
                    onChange={(event) => updateReconciliation("narrative", event.target.value)}
                    placeholder="Enter narrative"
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
