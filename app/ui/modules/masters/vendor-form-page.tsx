"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { getVendor, patchVendor, sapUpsertVendor } from "@/app/ui-services/ui-api-linkservice/vendors";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import {
  EMPTY_VENDOR,
  type VendorRecord,
} from "@/app/ui/modules/masters/vendor-data";
import { masterStatusLabel } from "@/app/ui/modules/masters/master-status";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<VendorRecord, "id">;

const fieldClass = "app-auth-field px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-70";

type FieldConfig = {
  key: keyof FormState;
  label: string;
  type?: "text" | "date" | "textarea" | "select";
  options?: string[];
  required?: boolean;
  placeholder?: string;
  wide?: boolean;
  readOnly?: boolean;
};

const TAB_FIELDS: Record<TabId, FieldConfig[]> = {
  identity: [
    { key: "code", label: "code", required: true, placeholder: "300012" },
    { key: "name", label: "name", required: true, placeholder: "HPCL" },
    {
      key: "type",
      label: "type",
      type: "select",
      options: ["SUPPLIER", "CARRIER", "DEVICE"],
    },
  ],
  governance: [
    { key: "validFrom", label: "validFrom", type: "date", required: true },
    { key: "validTo", label: "validTo", type: "date" },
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
    { key: "active", label: "active", type: "select", options: ["Yes", "No"] },
    { key: "status", label: "status", readOnly: true },
    { key: "versionNo", label: "versionNo", readOnly: true },
    { key: "externalId", label: "externalId", required: true, placeholder: "V-HPCL" },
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

function newCreateForm(): FormState {
  return {
    ...EMPTY_VENDOR,
    validFrom: new Date().toISOString().slice(0, 10),
  };
}

type VendorFormPageProps = {
  mode: "create" | "view" | "edit";
  recordId?: string;
};

export function VendorFormPage({ mode, recordId }: VendorFormPageProps) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_VENDOR);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(mode !== "create");
  const [error, setError] = useState<string | null>(null);
  const readOnly = mode === "view";

  useEffect(() => {
    setTab("identity");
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
      setError("Sign in is required to open this vendor.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getVendor(accessToken, recordId)
      .then((record) => {
        if (cancelled) return;
        const { id: _id, ...values } = record;
        void _id;
        setForm(values);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load vendor.");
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
      setError("Sign in is required to save vendors.");
      return;
    }
    if (!form.code.trim() || !form.name.trim() || !form.externalId.trim()) {
      setTab(!form.code.trim() || !form.name.trim() ? "identity" : "system");
      setError("code, name, and externalId are required.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const payload = {
        ...form,
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        externalId: form.externalId.trim(),
        reason: form.reason || (mode === "edit" ? "Correction" : "New record"),
      };
      if (mode === "edit" && recordId) {
        try {
          await patchVendor(accessToken, recordId, payload);
        } catch (patchError) {
          const message = patchError instanceof Error ? patchError.message : "";
          if (!/method not allowed/i.test(message)) throw patchError;
          await sapUpsertVendor(accessToken, payload);
        }
      } else {
        await sapUpsertVendor(accessToken, payload);
      }
      window.location.assign("/masters/vendor-supplier");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save vendor.");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "create" ? "Create vendor" : mode === "view" ? "View vendor" : "Edit vendor";

  return (
    <DummyMasterFormLayout
      listHref="/masters/vendor-supplier"
      crumb="Vendor / Supplier"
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
        <p className="text-sm text-[var(--chrome-muted)]">Loading vendor…</p>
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
