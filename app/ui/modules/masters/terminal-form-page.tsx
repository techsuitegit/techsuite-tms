"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { createTerminal, getTerminal, updateTerminal } from "@/app/ui-services/ui-api-linkservice/terminals";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import { EMPTY_TERMINAL, type TerminalRecord } from "@/app/ui/modules/masters/terminal-data";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "location", label: "Location" },
  { id: "operations", label: "Operations" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<TerminalRecord, "id">;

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
    { key: "code", label: "Code", required: true, placeholder: "TRM-00003" },
    { key: "name", label: "Name", required: true, placeholder: "Terminal name" },
    {
      key: "ownership",
      label: "Ownership",
      type: "select",
      options: ["OWN", "SUPPLIER", "JV", "LEASED"],
    },
    { key: "shippingPointCode", label: "Shipping_point", placeholder: "SP-CHE-01" },
    { key: "vendorCode", label: "Vendor", placeholder: "VND-00001" },
    { key: "isParent", label: "Is_parent", type: "select", options: ["Yes", "No"] },
  ],
  location: [
    { key: "address", label: "Address", placeholder: "Terminal address", wide: true },
    { key: "countryName", label: "Country", placeholder: "India" },
    { key: "stateName", label: "State", placeholder: "Tamil Nadu" },
    { key: "cityName", label: "City", placeholder: "Chennai" },
    { key: "pincode", label: "Pincode", placeholder: "600057" },
    { key: "latitude", label: "Latitude", placeholder: "13.2333" },
    { key: "longitude", label: "Longitude", placeholder: "80.3333" },
  ],
  operations: [
    { key: "productsAvailable", label: "Products_available", placeholder: "MS, HSD", wide: true },
    { key: "rackPriceRef", label: "Rack_price_ref", placeholder: "RACK-CHE-01" },
    { key: "freightToSp", label: "Freight_to_sp", placeholder: "1250" },
    { key: "hazmatClass", label: "Hazmat_class", placeholder: "3" },
  ],
  governance: [
    {
      key: "reason",
      label: "Reason",
      type: "select",
      options: ["New record", "Correction", "Regulatory update", "Commercial change"],
      required: true,
      wide: true,
    },
    { key: "changeNote", label: "Change-note", type: "textarea", wide: true },
  ],
  system: [
    { key: "validFrom", label: "Valid-from", type: "date", required: true },
    { key: "validTo", label: "Valid_to", type: "date" },
    { key: "status", label: "Status", type: "select", options: ["DRAFT", "PENDING", "PUBLISHED", "REJECTED"] },
    { key: "versionNo", label: "Version-no", placeholder: "1" },
    { key: "externalId", label: "External_Id", placeholder: "EXT-TRM-03" },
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

type TerminalFormPageProps = {
  mode: "create" | "view" | "edit";
  recordId?: string;
};

export function TerminalFormPage({ mode, recordId }: TerminalFormPageProps) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_TERMINAL);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const readOnly = mode === "view";

  useEffect(() => {
    setTab("identity");
    setError(null);
    if (mode === "create") {
      setForm({ ...EMPTY_TERMINAL, validFrom: new Date().toISOString().slice(0, 10) });
      return;
    }
    if (!hasHydrated) return;
    if (!accessToken || !recordId) {
      setError(accessToken ? "Record was not found." : "Sign in is required to load this terminal.");
      return;
    }
    let cancelled = false;
    void getTerminal(accessToken, recordId)
      .then((record) => {
        if (cancelled) return;
        const { id: _id, ...values } = record;
        void _id;
        setForm(values);
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        setError(loadError instanceof Error ? loadError.message : "Unable to load this terminal.");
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
    if (readOnly || saving) return;
    if (!form.code.trim() || !form.name.trim() || !form.validFrom.trim()) {
      setTab(!form.code.trim() || !form.name.trim() ? "identity" : "system");
      setError("Code, name, and valid-from are required.");
      return;
    }
    if (!accessToken) {
      setError("Sign in is required to save this terminal.");
      return;
    }
    const values = {
      ...form,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
    };
    setSaving(true);
    setError(null);
    try {
      if (mode === "edit" && recordId) {
        await updateTerminal(accessToken, recordId, values);
      } else {
        await createTerminal(accessToken, values);
      }
      window.location.assign("/masters/terminal");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save this terminal.");
      setSaving(false);
    }
  }

  const title = mode === "create" ? "Create terminal" : mode === "view" ? "View terminal" : "Edit terminal";

  return (
    <DummyMasterFormLayout
      listHref="/masters/terminal"
      crumb="Terminal"
      title={title}
      mode={mode}
      recordId={recordId}
      tabs={TABS}
      tab={tab}
      onTab={(id) => setTab(id as TabId)}
      onSubmit={onSubmit}
      error={error}
      busy={saving}
    >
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
                  disabled={readOnly || (field.key === "status" && mode === "create")}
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
    </DummyMasterFormLayout>
  );
}
