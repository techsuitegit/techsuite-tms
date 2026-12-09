"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { createCostCentre, getCostCentre, updateCostCentre } from "@/app/ui-services/ui-api-linkservice/cost-centres";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import {
  EMPTY_COST_CENTER,
  type CostCenterRecord,
} from "@/app/ui/modules/masters/cost-center-data";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "finance", label: "Finance" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<CostCenterRecord, "id">;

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
    { key: "code", label: "Code", required: true, placeholder: "CC-2013" },
    { key: "name", label: "Name", required: true, placeholder: "Cost centre name" },
    { key: "divisionId", label: "Division_Id", required: true, placeholder: "DIV-WEST" },
    { key: "shippingPointId", label: "Shipping_point_Id", placeholder: "SP-1001" },
    {
      key: "type",
      label: "Type",
      type: "select",
      options: ["DELIVERY", "FLEET", "DEPOT", "SALES", "ADMIN", "SERVICE"],
    },
  ],
  finance: [
    { key: "budgetOwner", label: "Budget_owner", placeholder: "Ops lead" },
    { key: "defaultGl", label: "Default_gl", placeholder: "6100-100" },
    { key: "annualBudget", label: "Annual_budget", placeholder: "1850000" },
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
    { key: "active", label: "Active", type: "select", options: ["Yes", "No"] },
    { key: "validFrom", label: "Valid-from", type: "date", required: true },
    { key: "validTo", label: "Valid_to", type: "date" },
    { key: "status", label: "Status", type: "select", options: ["Active", "Inactive"] },
    { key: "versionNo", label: "Version-no", placeholder: "1" },
    { key: "externalId", label: "External_Id", placeholder: "EXT-CC-2013" },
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

type CostCenterFormPageProps = {
  mode: "create" | "view" | "edit";
  recordId?: string;
};

export function CostCenterFormPage({ mode, recordId }: CostCenterFormPageProps) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_COST_CENTER);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const readOnly = mode === "view";

  useEffect(() => {
    setTab("identity");
    setError(null);
    if (mode === "create") {
      setForm({ ...EMPTY_COST_CENTER });
      return;
    }
    if (!hasHydrated) return;
    if (!accessToken || !recordId) {
      setError(accessToken ? "Record was not found." : "Sign in is required to load this cost centre.");
      return;
    }
    let cancelled = false;
    void getCostCentre(accessToken, recordId)
      .then((record) => {
        if (cancelled) return;
        const { id: _id, ...values } = record;
        void _id;
        setForm(values);
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        setError(loadError instanceof Error ? loadError.message : "Unable to load this cost centre.");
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
    if (!form.code.trim() || !form.name.trim() || !form.divisionId.trim() || !form.validFrom.trim()) {
      setTab(!form.code.trim() || !form.name.trim() || !form.divisionId.trim() ? "identity" : "system");
      setError("Code, name, division, and valid-from are required.");
      return;
    }
    if (!accessToken) {
      setError("Sign in is required to save this cost centre.");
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
        await updateCostCentre(accessToken, recordId, values);
      } else {
        await createCostCentre(accessToken, values);
      }
      window.location.assign("/masters/cost-center");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save this cost centre.");
      setSaving(false);
    }
  }

  const title = mode === "create" ? "Create cost centre" : mode === "view" ? "View cost centre" : "Edit cost centre";

  return (
    <DummyMasterFormLayout
      listHref="/masters/cost-center"
      crumb="Cost Centre"
      title={title}
      mode={mode}
      recordId={recordId}
      tabs={TABS}
      tab={tab}
      onTab={(id) => setTab(id as TabId)}
      onSubmit={onSubmit}
      error={error}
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

    </DummyMasterFormLayout>
  );
}
