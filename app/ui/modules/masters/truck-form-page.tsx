"use client";

import { Plus, Trash2 } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import {
  createVehicle,
  getVehicle,
  submitVehicleIfDraft,
  updateVehicle,
} from "@/app/ui-services/ui-api-linkservice/vehicles";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import {
  EMPTY_TRUCK,
  type TruckCompartment,
  type TruckRecord,
} from "@/app/ui/modules/masters/truck-data";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "assignment", label: "Assignment" },
  { id: "capacity", label: "Capacity" },
  { id: "restriction", label: "Restriction Parameters" },
  { id: "devices", label: "Devices" },
  { id: "compliance", label: "Compliance" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<TruckRecord, "id">;

const fieldClass = "app-auth-field px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-70";

type ScalarKey = Exclude<keyof FormState, "compartments">;

type FieldConfig = {
  key: ScalarKey;
  label: string;
  type?: "text" | "date" | "textarea" | "select";
  options?: string[];
  required?: boolean;
  placeholder?: string;
  wide?: boolean;
};

const TAB_FIELDS: Record<TabId, FieldConfig[]> = {
  identity: [
    { key: "code", label: "Code", required: true, placeholder: "TRK-4013" },
    { key: "plate", label: "plate", required: true, placeholder: "AB-4412" },
    { key: "vin", label: "vin", placeholder: "2FUPCSAK0N1234001" },
    { key: "make", label: "make", placeholder: "Freightliner" },
    { key: "model", label: "model", placeholder: "Cascadia" },
    { key: "modelYear", label: "modelYear", placeholder: "2023" },
    {
      key: "vehicleClass",
      label: "vehicleClass",
      type: "select",
      options: ["TANK_TRAILER", "TRANSPORT_TRACTOR", "BOBTAIL_LPG", "BOBTAIL_REFINED", "CYLINDER_TRUCK"],
    },
  ],
  assignment: [
    { key: "shippingPointId", label: "shippingPointId", placeholder: "SP-1001" },
    { key: "costCentreId", label: "costCentreId", placeholder: "CC-2001" },
  ],
  capacity: [
    { key: "capacity", label: "capacity", placeholder: "42000" },
    { key: "capacityUomId", label: "capacityUomId", placeholder: "L" },
    { key: "gvwKg", label: "gvwKg", placeholder: "39500" },
    { key: "tareKg", label: "tareKg", placeholder: "12800" },
    { key: "heightM", label: "heightM", placeholder: "3.80" },
    { key: "lengthM", label: "lengthM", placeholder: "14.20" },
  ],
  restriction: [
    { key: "hazmatClass", label: "hazmatClass", placeholder: "3" },
    {
      key: "axleConfig",
      label: "axleConfig",
      type: "select",
      options: ["AXLE_2_RIGID", "AXLE_3_RIGID", "TRACTOR_TRI"],
    },
    { key: "ptlMinPct", label: "ptlMinPct", placeholder: "85" },
  ],
  devices: [{ key: "gpsDeviceId", label: "gpsDeviceId", placeholder: "GPS-RDT-01" }],
  compliance: [
    { key: "insuranceExpiry", label: "insuranceExpiry", type: "date" },
    { key: "fitnessExpiry", label: "fitnessExpiry", type: "date" },
    { key: "permitExpiry", label: "permitExpiry", type: "date" },
    { key: "validFrom", label: "validFrom", type: "date" },
    { key: "validTo", label: "validTo", type: "date" },
  ],
  governance: [{ key: "changeNote", label: "changeNote", type: "textarea", wide: true }],
  system: [
    { key: "status", label: "status", type: "select", options: ["Active", "Inactive"] },
    { key: "versionNo", label: "versionNo", placeholder: "1" },
    { key: "externalId", label: "externalId", placeholder: "EXT-TRK-4013" },
  ],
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

type TruckFormPageProps = {
  mode: "create" | "view" | "edit";
  recordId?: string;
};

export function TruckFormPage({ mode, recordId }: TruckFormPageProps) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_TRUCK);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(mode !== "create");
  const [error, setError] = useState<string | null>(null);
  const readOnly = mode === "view";

  useEffect(() => {
    setTab("identity");
    setError(null);
    setBusy(false);
    if (mode === "create") {
      setForm({
        ...EMPTY_TRUCK,
        vehicleClass: "TANK_TRAILER",
        axleConfig: "TRACTOR_TRI",
        validFrom: new Date().toISOString().slice(0, 10),
        compartments: [{ materialId: "", volume: "" }],
      });
      setLoading(false);
      return;
    }
    if (!hasHydrated) return;
    if (!recordId || !accessToken) {
      setLoading(false);
      setError("Sign in is required to open this truck.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getVehicle(accessToken, recordId)
      .then((record) => {
        if (cancelled) return;
        const { id: _id, ...values } = record;
        void _id;
        setForm({
          ...values,
          compartments: values.compartments.length
            ? values.compartments.map((item) => ({ ...item }))
            : [{ materialId: "", volume: "" }],
        });
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load truck.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated, mode, recordId]);

  function set<K extends ScalarKey>(key: K, value: FormState[K]) {
    if (readOnly) return;
    setForm((current) => ({ ...current, [key]: value }));
  }

  function setCompartment(index: number, key: keyof TruckCompartment, value: string) {
    if (readOnly) return;
    setForm((current) => ({
      ...current,
      compartments: current.compartments.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [key]: value } : item,
      ),
    }));
  }

  function addCompartment() {
    if (readOnly) return;
    setForm((current) => ({
      ...current,
      compartments: [...current.compartments, { materialId: "", volume: "" }],
    }));
  }

  function removeCompartment(index: number) {
    if (readOnly) return;
    setForm((current) => ({
      ...current,
      compartments:
        current.compartments.length <= 1
          ? [{ materialId: "", volume: "" }]
          : current.compartments.filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy) return;
    if (!accessToken) {
      setError("Sign in is required to save trucks.");
      return;
    }
    if (!form.code.trim() || !form.plate.trim() || !form.validFrom) {
      setTab(!form.code.trim() || !form.plate.trim() ? "identity" : "compliance");
      setError("code, plate, and valid from are required.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const values = {
        ...form,
        code: form.code.trim().toUpperCase(),
        plate: form.plate.trim().toUpperCase(),
        compartments: form.compartments.filter((item) => item.materialId.trim() || item.volume.trim()),
      };
      if (mode === "edit" && recordId) {
        await updateVehicle(accessToken, recordId, values);
      } else {
        const createdId = await createVehicle(accessToken, values);
        if (createdId) await submitVehicleIfDraft(accessToken, createdId);
      }
      window.location.assign("/masters/truck");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save truck.");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "create" ? "Create truck" : mode === "view" ? "View truck" : "Edit truck";

  return (
    <DummyMasterFormLayout
      listHref="/masters/truck"
      crumb="Truck"
      title={title}
      mode={mode}
      recordId={recordId}
      tabs={TABS}
      tab={tab}
      onTab={(id) => setTab(id as TabId)}
      onSubmit={onSubmit}
      error={error}
      busy={busy || loading}
    >
      {loading ? (
        <p className="text-sm text-[var(--chrome-muted)]">Loading truck…</p>
      ) : (
      <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {TAB_FIELDS[tab].map((field) => {
          const value = form[field.key];
          if (field.type === "textarea") {
            return (
              <Field key={field.key} label={field.label} wide={field.wide}>
                <textarea
                  className={`${fieldClass} min-h-[88px] resize-y`}
                  value={value}
                  onChange={(event) => set(field.key, event.target.value as FormState[typeof field.key])}
                  placeholder={field.placeholder}
                  disabled={readOnly}
                />
              </Field>
            );
          }
          if (field.type === "select") {
            return (
              <Field key={field.key} label={field.label} wide={field.wide}>
                <select
                  className={fieldClass}
                  value={value}
                  onChange={(event) => set(field.key, event.target.value as FormState[typeof field.key])}
                  disabled={readOnly}
                >
                  {(field.options ?? []).map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>
            );
          }
          return (
            <Field key={field.key} label={field.label} wide={field.wide}>
              <input
                className={fieldClass}
                type={field.type === "date" ? "date" : "text"}
                value={value}
                onChange={(event) => set(field.key, event.target.value as FormState[typeof field.key])}
                placeholder={field.placeholder}
                required={field.required}
                disabled={readOnly}
              />
            </Field>
          );
        })}
      </div>

      {tab === "capacity" ? (
        <div className="mt-5 rounded-2xl border border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_35%,white)] p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--chrome-muted)]">
              compartments[]
            </p>
            {readOnly ? null : (
              <button type="button" className="app-btn-secondary py-1 text-xs" onClick={addCompartment}>
                <Plus size={12} />
                Add
              </button>
            )}
          </div>
          <div className="space-y-2">
            {form.compartments.map((item, index) => (
              <div key={"compartment-" + index} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input
                  className={fieldClass}
                  value={item.materialId}
                  onChange={(event) => setCompartment(index, "materialId", event.target.value)}
                  placeholder="compartments[].materialId"
                  disabled={readOnly}
                />
                <input
                  className={fieldClass}
                  value={item.volume}
                  onChange={(event) => setCompartment(index, "volume", event.target.value)}
                  placeholder="compartments[].volume"
                  disabled={readOnly}
                />
                {readOnly ? null : (
                  <button
                    type="button"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-red-500 hover:bg-red-50"
                    aria-label="Remove compartment"
                    onClick={() => removeCompartment(index)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : null}
      </>
      )}
    </DummyMasterFormLayout>
  );
}
