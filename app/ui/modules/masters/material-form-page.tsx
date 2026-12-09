"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import {
  createMaterial,
  getMaterial,
  submitMaterialIfDraft,
  updateMaterial,
} from "@/app/ui-services/ui-api-linkservice/materials";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import {
  EMPTY_MATERIAL,
  type MaterialRecord,
} from "@/app/ui/modules/masters/material-data";
import { masterStatusLabel } from "@/app/ui/modules/masters/master-status";

const TABS = [
  { id: "basic", label: "Basic Data" },
  { id: "hamzat", label: "Hamzat" },
  { id: "measurement", label: "Measurement" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<MaterialRecord, "id">;

const fieldClass = "app-auth-field px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-70";

type FieldConfig = {
  key: keyof FormState;
  label: string;
  type?: "text" | "date" | "textarea" | "select";
  options?: string[];
  required?: boolean;
  placeholder?: string;
  wide?: boolean;
  lockAfterSave?: boolean;
  readOnly?: boolean;
};

const TAB_FIELDS: Record<TabId, FieldConfig[]> = {
  basic: [
    { key: "code", label: "Code", required: true, placeholder: "SAP material number", lockAfterSave: true },
    { key: "name", label: "name", required: true, placeholder: "Material name" },
    { key: "industryDesc", label: "industryDesc", placeholder: "Petroleum fuels" },
    { key: "materialGroup", label: "materialGroup", placeholder: "FUEL-LIQ" },
    {
      key: "itemCategoryGroup",
      label: "itemCategoryGroup",
      type: "select",
      options: ["NORM", "NLAG", "VERP", "DIEN", "LEIH"],
    },
    { key: "authGroup", label: "authGroup", placeholder: "FUEL" },
    { key: "crossPlant", label: "crossPlant", type: "select", options: ["Yes", "No"] },
    { key: "longText", label: "longText", type: "textarea", wide: true },
  ],
  hamzat: [
    { key: "dgProfile", label: "dgProfile", placeholder: "DG-FLAM-3" },
    {
      key: "dgPackStatus",
      label: "dgPackStatus",
      type: "select",
      options: ["Approved", "Restricted", "Prohibited", "Not applicable"],
    },
    { key: "packagingCode", label: "packagingCode", placeholder: "IBC-31HA1" },
    { key: "envRelevant", label: "envRelevant", type: "select", options: ["Yes", "No"] },
    { key: "inBulkLiquid", label: "inBulkLiquid", type: "select", options: ["Yes", "No"] },
    { key: "highlyViscous", label: "highlyViscous", type: "select", options: ["Yes", "No"] },
    { key: "unNumber", label: "unNumber", placeholder: "UN1202" },
  ],
  measurement: [
    { key: "baseUomId", label: "baseUomId", placeholder: "L" },
    { key: "altUomId", label: "altUomId", placeholder: "KG" },
    { key: "altFactor", label: "altFactor", placeholder: "0.84" },
    { key: "grossWeight", label: "grossWeight", placeholder: "840" },
    { key: "netWeight", label: "netWeight", placeholder: "840" },
    { key: "volume", label: "volume", placeholder: "1000" },
    { key: "volumeUomId", label: "volumeUomId", placeholder: "L" },
    { key: "dimensions", label: "dimensions", placeholder: "Bulk" },
    { key: "ean", label: "ean", placeholder: "4001234567890" },
    { key: "eanCategory", label: "eanCategory", placeholder: "HE" },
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
    { key: "validFrom", label: "validFrom", type: "date", required: true },
    { key: "validTo", label: "validTo", type: "date" },
    { key: "status", label: "status", readOnly: true },
    { key: "versionNo", label: "versionNo", readOnly: true },
    { key: "externalId", label: "externalId", placeholder: "EXT-MAT-DSL" },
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

type MaterialFormPageProps = {
  mode: "create" | "view" | "edit";
  recordId?: string;
};

function newCreateForm(): FormState {
  return {
    ...EMPTY_MATERIAL,
    validFrom: new Date().toISOString().slice(0, 10),
    reason: "New record",
  };
}

export function MaterialFormPage({ mode, recordId }: MaterialFormPageProps) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("basic");
  const [form, setForm] = useState<FormState>(EMPTY_MATERIAL);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(mode !== "create");
  const [error, setError] = useState<string | null>(null);
  const readOnly = mode === "view";

  useEffect(() => {
    setTab("basic");
    setError(null);
    setBusy(false);
    if (mode === "create") {
      setForm(newCreateForm());
      setLoading(false);
      return;
    }
    if (!hasHydrated) return;
    if (!recordId || !accessToken) {
      setLoading(false);
      setError("Sign in is required to open this material.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getMaterial(accessToken, recordId)
      .then((record) => {
        if (cancelled) return;
        const { id: _id, ...values } = record;
        void _id;
        setForm(values);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load material.");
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
      setError("Sign in is required to save materials.");
      return;
    }
    if (!form.code.trim() || !form.name.trim() || !form.validFrom) {
      setTab(!form.code.trim() || !form.name.trim() ? "basic" : "system");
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
        reason: form.reason || (mode === "edit" ? "Correction" : "New record"),
      };
      if (mode === "edit" && recordId) {
        await updateMaterial(accessToken, recordId, values);
      } else {
        const createdId = await createMaterial(accessToken, values);
        if (createdId) {
          await submitMaterialIfDraft(accessToken, createdId, values.reason);
        }
      }
      window.location.assign("/masters/material");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save material.");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "create" ? "Create material" : mode === "view" ? "View material" : "Edit material";

  return (
    <DummyMasterFormLayout
      listHref="/masters/material"
      crumb="Material"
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
        <p className="text-sm text-[var(--chrome-muted)]">Loading material…</p>
      ) : (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {TAB_FIELDS[tab].map((field) => {
          const value = field.key === "status" ? masterStatusLabel(form.status) : form[field.key];
          const disabled = readOnly || field.readOnly;
          if (field.type === "textarea") {
            return (
              <Field key={field.key} label={field.label} wide={field.wide}>
                <textarea
                  className={`${fieldClass} min-h-[88px] resize-y`}
                  value={value}
                  onChange={(event) => set(field.key, event.target.value as FormState[typeof field.key])}
                  placeholder={field.placeholder}
                  disabled={disabled}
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
                  disabled={disabled}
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
                disabled={disabled}
              />
            </Field>
          );
        })}
      </div>
      )}

    </DummyMasterFormLayout>
  );
}
