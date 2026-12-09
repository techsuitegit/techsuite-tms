"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import {
  createHaulier,
  getHaulier,
  submitHaulierIfDraft,
  updateHaulier,
} from "@/app/ui-services/ui-api-linkservice/hauliers";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import {
  EMPTY_HAULIER,
  type HaulierRecord,
} from "@/app/ui/modules/masters/haulier-data";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "capability", label: "Capability" },
  { id: "rateCard", label: "Rate card" },
  { id: "contract", label: "Contract" },
  { id: "performance", label: "Performance" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<HaulierRecord, "id">;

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
    { key: "code", label: "code", required: true, placeholder: "HLR-2013" },
    { key: "name", label: "name", required: true, placeholder: "Prairie Bulk Carriers" },
    { key: "registration", label: "registration", placeholder: "AB-CVOR-441902" },
    { key: "dispatchContact", label: "dispatchContact", placeholder: "Dale Henson" },
    { key: "dispatchPhone", label: "dispatchPhone", placeholder: "403-555-2101" },
    { key: "email", label: "email", placeholder: "dispatch@haulier.example" },
  ],
  capability: [
    {
      key: "vehicleType",
      label: "vehicleType",
      type: "select",
      options: ["TANK_TRAILER", "BOBTAIL_LPG", "BOBTAIL_REFINED", "TRANSPORT_TRACTOR", "CYLINDER_TRUCK"],
    },
    { key: "unitsAvailable", label: "unitsAvailable", placeholder: "14" },
    { key: "zoneIds", label: "zoneIds", placeholder: "ZN-WEST,ZN-CENTRAL", wide: true },
    {
      key: "hazmatCertified",
      label: "hazmatCertified",
      type: "select",
      options: ["Yes", "No"],
    },
  ],
  rateCard: [
    {
      key: "rateBasis",
      label: "rateBasis",
      type: "select",
      options: ["PER_LITRE", "PER_KM", "PER_HOUR", "PER_TRIP", "PER_TONNE"],
    },
    { key: "rate", label: "rate", placeholder: "0.042" },
    { key: "minCharge", label: "minCharge", placeholder: "185" },
    { key: "demurrage", label: "demurrage", placeholder: "95/hr" },
    { key: "fuelSurcharge", label: "fuelSurcharge", placeholder: "8.5%" },
  ],
  contract: [
    { key: "contractStart", label: "contractStart", type: "date" },
    { key: "contractEnd", label: "contractEnd", type: "date" },
    { key: "insuranceExpiry", label: "insuranceExpiry", type: "date" },
    { key: "paymentTermsText", label: "paymentTermsText", placeholder: "Net 30", wide: true },
  ],
  performance: [
    { key: "rating", label: "rating", placeholder: "4.8" },
    { key: "onTimePct", label: "onTimePct", placeholder: "96.2" },
    { key: "accuracyPvt", label: "accuracyPvt", placeholder: "99.1" },
    { key: "tripsYtd", label: "tripsYtd", placeholder: "1840" },
    { key: "volumeYtd", label: "volumeYtd", placeholder: "12,400,000" },
    { key: "notes", label: "Notes", type: "textarea", wide: true },
  ],
  governance: [
    { key: "validFrom", label: "validFrom", type: "date" },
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
    { key: "status", label: "status", readOnly: true },
    { key: "versionNo", label: "versionNo", placeholder: "1" },
    { key: "externalId", label: "externalId", placeholder: "EXT-HLR-2013" },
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

type HaulierFormPageProps = {
  mode: "create" | "view" | "edit";
  recordId?: string;
};

export function HaulierFormPage({ mode, recordId }: HaulierFormPageProps) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_HAULIER);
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
        ...EMPTY_HAULIER,
        vehicleType: "BOBTAIL_LPG",
        rateBasis: "PER_LITRE",
        reason: "New record",
        validFrom: new Date().toISOString().slice(0, 10),
      });
      setLoading(false);
      return;
    }
    if (!hasHydrated) return;
    if (!recordId || !accessToken) {
      setLoading(false);
      setError("Sign in is required to open this haulier.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getHaulier(accessToken, recordId)
      .then((record) => {
        if (cancelled) return;
        const { id: _id, ...values } = record;
        void _id;
        setForm(values);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load haulier.");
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
      setError("Sign in is required to save hauliers.");
      return;
    }
    if (!form.code.trim() || !form.name.trim() || !form.validFrom || !form.contractStart || !form.contractEnd) {
      setTab(!form.code.trim() || !form.name.trim() ? "identity" : "contract");
      setError("code, name, valid from, and contract dates are required.");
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
        await updateHaulier(accessToken, recordId, values);
      } else {
        const createdId = await createHaulier(accessToken, values);
        if (createdId) await submitHaulierIfDraft(accessToken, createdId, values.reason);
      }
      window.location.assign("/masters/haulier");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save haulier.");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "create" ? "Create haulier" : mode === "view" ? "View haulier" : "Edit haulier";

  return (
    <DummyMasterFormLayout
      listHref="/masters/haulier"
      crumb="Haulier"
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
        <p className="text-sm text-[var(--chrome-muted)]">Loading haulier…</p>
      ) : (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {TAB_FIELDS[tab].map((field) => {
          const value = field.key === "status"
            ? form.status === "PUBLISHED" ? "Active" : "Inactive"
            : form[field.key];
          const fieldDisabled = readOnly || Boolean(field.readOnly);
          if (field.type === "textarea") {
            return (
              <Field key={field.key} label={field.label} wide={field.wide}>
                <textarea
                  className={`${fieldClass} min-h-[88px] resize-y`}
                  value={value}
                  onChange={(event) => set(field.key, event.target.value as FormState[typeof field.key])}
                  placeholder={field.placeholder}
                  disabled={fieldDisabled}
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
                  disabled={fieldDisabled}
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
                disabled={fieldDisabled}
              />
            </Field>
          );
        })}
      </div>
      )}

    </DummyMasterFormLayout>
  );
}
