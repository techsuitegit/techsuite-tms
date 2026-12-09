"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import {
  createStorageTank,
  getStorageTank,
  submitStorageTankIfDraft,
  updateStorageTank,
} from "@/app/ui-services/ui-api-linkservice/storage-tanks";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import {
  EMPTY_STORAGE_TANK,
  type StorageTankRecord,
} from "@/app/ui/modules/masters/storage-tank-data";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "physical", label: "Physical" },
  { id: "telemetry", label: "Telemetry" },
  { id: "compliance", label: "Compliance" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<StorageTankRecord, "id">;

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
    { key: "code", label: "Code", required: true, placeholder: "TK-3013" },
    { key: "name", label: "name", required: true, placeholder: "Tank name" },
    {
      key: "ownership",
      label: "ownership",
      type: "select",
      options: ["OWN", "CUSTOMER", "SUPPLIER", "Owned", "Customer", "Vendor", "Leased"],
    },
    { key: "materialId", label: "materialId", placeholder: "MAT-DSL" },
    { key: "legalEntityId", label: "legalEntityId", placeholder: "LE-WEST-01" },
    { key: "shippingPointId", label: "shippingPointId", placeholder: "SP-1001" },
    { key: "customerCode", label: "customerCode", placeholder: "CUST-440" },
    { key: "vendorId", label: "vendorId", placeholder: "VND-110" },
    { key: "dispatcherPointId", label: "dispatcherPointId", placeholder: "DP-1001" },
  ],
  physical: [
    { key: "capacityL", label: "capacityL", placeholder: "80000" },
    { key: "safeFillL", label: "safeFillL", placeholder: "72000" },
    { key: "safetyStockL", label: "safetyStockL", placeholder: "12000" },
    { key: "reorderL", label: "reorderL", placeholder: "16000" },
    { key: "capacityUomId", label: "capacityUomId", placeholder: "L" },
  ],
  telemetry: [
    {
      key: "gaugeType",
      label: "gaugeType",
      type: "select",
      options: ["Radar", "Servo", "Manual", "Float"],
    },
    { key: "gaugeDeviceRef", label: "gaugeDeviceRef", placeholder: "GDV-RDT-01" },
    { key: "lastCalibration", label: "lastCalibration", type: "date" },
  ],
  compliance: [
    { key: "inspectionDue", label: "inspectionDue", type: "date" },
    { key: "certificate", label: "certificate", placeholder: "CERT-TK-3013" },
    { key: "validFrom", label: "validFrom", type: "date" },
    { key: "validTo", label: "validTo", type: "date" },
  ],
  governance: [
    { key: "changeNote", label: "changeNote", type: "textarea", wide: true },
  ],
  system: [
    { key: "status", label: "status", type: "select", options: ["Active", "Inactive"] },
    { key: "versionNo", label: "versionNo", placeholder: "1" },
    { key: "externalId", label: "externalId", placeholder: "EXT-TK-3013" },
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

type StorageTankFormPageProps = {
  mode: "create" | "view" | "edit";
  recordId?: string;
};

export function StorageTankFormPage({ mode, recordId }: StorageTankFormPageProps) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_STORAGE_TANK);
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
        ...EMPTY_STORAGE_TANK,
        ownership: "OWN",
        validFrom: new Date().toISOString().slice(0, 10),
      });
      setLoading(false);
      return;
    }
    if (!hasHydrated) return;
    if (!recordId || !accessToken) {
      setLoading(false);
      setError("Sign in is required to open this storage tank.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getStorageTank(accessToken, recordId)
      .then((record) => {
        if (cancelled) return;
        const { id: _id, ...values } = record;
        void _id;
        setForm(values);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load storage tank.");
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
      setError("Sign in is required to save storage tanks.");
      return;
    }
    if (!form.code.trim() || !form.name.trim() || !form.validFrom) {
      setTab(!form.code.trim() || !form.name.trim() ? "identity" : "compliance");
      setError("code, name, and valid from are required.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const values = {
        ...form,
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
      };
      if (mode === "edit" && recordId) {
        await updateStorageTank(accessToken, recordId, values);
      } else {
        const createdId = await createStorageTank(accessToken, values);
        if (createdId) await submitStorageTankIfDraft(accessToken, createdId);
      }
      window.location.assign("/masters/storage-tank");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save storage tank.");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "create" ? "Create storage tank" : mode === "view" ? "View storage tank" : "Edit storage tank";

  return (
    <DummyMasterFormLayout
      listHref="/masters/storage-tank"
      crumb="Storage Tank"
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
        <p className="text-sm text-[var(--chrome-muted)]">Loading storage tank…</p>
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
