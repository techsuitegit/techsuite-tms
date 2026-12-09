"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { createUom, getUom, updateUom } from "@/app/ui-services/ui-api-linkservice/uoms";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import {
  CHANGE_REASONS,
  EMPTY_UOM,
  UOM_DIMENSIONS,
  UOM_ROUNDINGS,
  type UomRecord,
} from "@/app/ui/modules/masters/uom-data";
import { masterStatusLabel } from "@/app/ui/modules/masters/master-status";

const TABS = [{ id: "basic", label: "Basic Data" }] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<UomRecord, "id">;

const fieldClass = "app-auth-field px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-70";

type FieldConfig = {
  key: keyof FormState;
  label: string;
  type?: "text" | "date" | "textarea" | "select";
  options?: readonly string[];
  required?: boolean;
  placeholder?: string;
  wide?: boolean;
  readOnly?: boolean;
};

const TAB_FIELDS: Record<TabId, FieldConfig[]> = {
  basic: [
    { key: "code", label: "code", required: true, placeholder: "L" },
    { key: "name", label: "name", required: true, placeholder: "Litre" },
    { key: "isBase", label: "isBase", type: "select", options: ["Yes", "No"] },
    { key: "factorToBase", label: "factorToBase", required: true, placeholder: "1" },
    { key: "decimalPlaces", label: "decimalPlaces", required: true, placeholder: "3" },
    { key: "rounding", label: "rounding", type: "select", options: UOM_ROUNDINGS },
    { key: "dimensions", label: "dimensions", type: "select", options: UOM_DIMENSIONS },
    { key: "validFrom", label: "validFrom", type: "date", required: true },
    { key: "validTo", label: "validTo", type: "date" },
    { key: "reason", label: "reason", type: "select", options: CHANGE_REASONS },
    { key: "changeNote", label: "changeNote", type: "textarea", wide: true },
    { key: "status", label: "status", readOnly: true },
    { key: "versionNo", label: "versionNo", readOnly: true },
    { key: "externalId", label: "externalId", placeholder: "L" },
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

type UomFormPageProps = {
  mode: "create" | "view" | "edit";
  recordId?: string;
};

function newCreateForm(): FormState {
  return {
    ...EMPTY_UOM,
    validFrom: new Date().toISOString().slice(0, 10),
    reason: "New record",
  };
}

export function UomFormPage({ mode, recordId }: UomFormPageProps) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("basic");
  const [form, setForm] = useState<FormState>(EMPTY_UOM);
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
      setError("Sign in is required to open this UOM.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getUom(accessToken, recordId)
      .then((record) => {
        if (cancelled) return;
        const { id: _id, ...values } = record;
        void _id;
        setForm(values);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load UOM.");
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
      setError("Sign in is required to save UOM.");
      return;
    }
    if (!form.code.trim() || !form.name.trim() || !form.validFrom) {
      setTab("basic");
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
        await updateUom(accessToken, recordId, values);
      } else {
        await createUom(accessToken, values);
      }
      window.location.assign("/masters/uom");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save UOM.");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "create" ? "Create UOM" : mode === "view" ? "View UOM" : "Edit UOM";

  return (
    <DummyMasterFormLayout
      listHref="/masters/uom"
      crumb="UOM"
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
        <p className="text-sm text-[var(--chrome-muted)]">Loading UOM…</p>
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
                      <option key={option || "none"} value={option}>
                        {option || "—"}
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
