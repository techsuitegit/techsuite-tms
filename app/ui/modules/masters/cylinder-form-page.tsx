"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import {
  createCylinder,
  getCylinder,
  submitCylinderIfDraft,
  updateCylinder,
} from "@/app/ui-services/ui-api-linkservice/cylinders";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import {
  EMPTY_CYLINDER,
  type CylinderRecord,
} from "@/app/ui/modules/masters/cylinder-data";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "physical", label: "Physical" },
  { id: "compliance", label: "Compliance" },
  { id: "movements", label: "Movements" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<CylinderRecord, "id">;

const fieldClass = "app-auth-field px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-70";

type FieldConfig = {
  key: keyof FormState;
  label: string;
  type?: "text" | "date" | "textarea" | "select";
  options?: string[];
  required?: boolean;
  placeholder?: string;
  wide?: boolean;
};

const TAB_FIELDS: Record<TabId, FieldConfig[]> = {
  identity: [
    { key: "code", label: "Code", required: true, placeholder: "CYL-5013" },
    { key: "serial", label: "serial", required: true, placeholder: "SN-RDT-5013" },
    { key: "rfid", label: "rfid", placeholder: "RFID-A1B5013" },
    { key: "materialId", label: "MaterialId", placeholder: "MAT-LPG" },
    { key: "shippingPointId", label: "shippingPointId", placeholder: "SP-1001" },
  ],
  physical: [
    {
      key: "size",
      label: "size",
      type: "select",
      options: ["LB20_KG9", "LB30_KG14", "LB40_KG18", "LB100_KG45"],
    },
    { key: "tareKg", label: "tareKg", placeholder: "16.4" },
    { key: "fillCapacity", label: "fillCapacity", placeholder: "45" },
    {
      key: "valveType",
      label: "valveType",
      type: "select",
      options: ["POL", "OPD", "ACME"],
    },
  ],
  compliance: [
    { key: "requalificationDue", label: "requalificationDue", type: "date" },
    { key: "validFrom", label: "validFrom", type: "date" },
    { key: "validTo", label: "validTo", type: "date" },
  ],
  movements: [
    {
      key: "custodyState",
      label: "custodyState",
      type: "select",
      options: ["PLANT", "TRUCK", "CUSTOMER", "IN_TRANSIT", "MAINTENANCE"],
    },
    { key: "locationText", label: "locationText", placeholder: "Cage / bay / customer", wide: true },
  ],
  governance: [
    {
      key: "reason",
      label: "reason",
      type: "select",
      options: ["Correction", "New record", "Regulatory update", "Commercial change"],
      wide: true,
    },
    { key: "changeNote", label: "changeNote", type: "textarea", wide: true },
  ],
  system: [
    { key: "status", label: "status", type: "select", options: ["Active", "Inactive"] },
    { key: "versionNo", label: "versionNo", placeholder: "1" },
    { key: "externalId", label: "externalId", placeholder: "EXT-CYL-5013" },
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

type CylinderFormPageProps = {
  mode: "create" | "view" | "edit";
  recordId?: string;
};

export function CylinderFormPage({ mode, recordId }: CylinderFormPageProps) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_CYLINDER);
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
        ...EMPTY_CYLINDER,
        size: "LB40_KG18",
        valveType: "POL",
        custodyState: "PLANT",
        reason: "New record",
        validFrom: new Date().toISOString().slice(0, 10),
      });
      setLoading(false);
      return;
    }
    if (!hasHydrated) return;
    if (!recordId || !accessToken) {
      setLoading(false);
      setError("Sign in is required to open this cylinder.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getCylinder(accessToken, recordId)
      .then((record) => {
        if (cancelled) return;
        const { id: _id, ...values } = record;
        void _id;
        setForm(values);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load cylinder.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated, mode, recordId]);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    if (readOnly) return;
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy) return;
    if (!accessToken) {
      setError("Sign in is required to save cylinders.");
      return;
    }
    if (!form.code.trim() || !form.serial.trim() || !form.validFrom) {
      setTab(!form.code.trim() || !form.serial.trim() ? "identity" : "compliance");
      setError("code, serial, and valid from are required.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const values = {
        ...form,
        code: form.code.trim().toUpperCase(),
        serial: form.serial.trim(),
        reason: form.reason || (mode === "edit" ? "Correction" : "New record"),
      };
      if (mode === "edit" && recordId) {
        await updateCylinder(accessToken, recordId, values);
      } else {
        const createdId = await createCylinder(accessToken, values);
        if (createdId) await submitCylinderIfDraft(accessToken, createdId, values.reason);
      }
      window.location.assign("/masters/cylinder");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save cylinder.");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "create" ? "Create cylinder" : mode === "view" ? "View cylinder" : "Edit cylinder";

  return (
    <DummyMasterFormLayout
      listHref="/masters/cylinder"
      crumb="Cylinder"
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
        <p className="text-sm text-[var(--chrome-muted)]">Loading cylinder…</p>
      ) : (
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
      )}

    </DummyMasterFormLayout>
  );
}
