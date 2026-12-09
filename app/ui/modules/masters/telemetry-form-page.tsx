"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import {
  createTelemetry,
  getTelemetry,
  submitTelemetryIfDraft,
  updateTelemetry,
} from "@/app/ui-services/ui-api-linkservice/telemetry";
import { listVendors, type VendorRecord } from "@/app/ui-services/ui-api-linkservice/vendors";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import {
  EMPTY_TELEMETRY,
  type TelemetryRecord,
} from "@/app/ui/modules/masters/telemetry-data";
import { masterStatusLabel } from "@/app/ui/modules/masters/master-status";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "pairing", label: "Pairing" },
  { id: "health", label: "Health" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<TelemetryRecord, "id">;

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
    { key: "code", label: "code", required: true, placeholder: "TEL-7013" },
    { key: "vendorId", label: "vendorId", placeholder: "DEVICE vendor UUID" },
    { key: "model", label: "model", required: true, placeholder: "TankLink 4G" },
    { key: "imei", label: "imei", required: true, placeholder: "356938035643809" },
  ],
  pairing: [
    {
      key: "pairingState",
      label: "pairingState",
      type: "select",
      options: ["Unpaired", "Pending", "Paired", "Lost"],
    },
    { key: "storageTankId", label: "StorageTankId", placeholder: "TK-3001" },
    {
      key: "cadence",
      label: "cadence",
      type: "select",
      options: ["5m", "15m", "30m", "1h", "6h", "24h"],
    },
  ],
  health: [
    {
      key: "health",
      label: "health",
      type: "select",
      options: ["Healthy", "Warning", "Critical", "Offline"],
    },
    { key: "batteryPct", label: "batteryPct", placeholder: "92" },
    { key: "signal", label: "signal", placeholder: "-68 dBm" },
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
    { key: "status", label: "status", readOnly: true },
    { key: "versionNo", label: "versionNo", readOnly: true },
    { key: "externalId", label: "externalId", placeholder: "EXT-TEL-7013" },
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

function uniqueCode() {
  return `TEL-${Date.now().toString(36).toUpperCase()}`;
}

function newCreateForm(): FormState {
  return {
    ...EMPTY_TELEMETRY,
    code: uniqueCode(),
    validFrom: new Date().toISOString().slice(0, 10),
  };
}

type TelemetryFormPageProps = {
  mode: "create" | "view" | "edit";
  recordId?: string;
};

export function TelemetryFormPage({ mode, recordId }: TelemetryFormPageProps) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_TELEMETRY);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(mode !== "create");
  const [error, setError] = useState<string | null>(null);
  const [vendors, setVendors] = useState<VendorRecord[]>([]);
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
      setError("Sign in is required to open this telemetry device.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getTelemetry(accessToken, recordId)
      .then((record) => {
        if (cancelled) return;
        const { id: _id, ...values } = record;
        void _id;
        setForm(values);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load telemetry.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated, mode, recordId]);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    void listVendors(accessToken, "DEVICE")
      .then((items) => {
        if (!cancelled) setVendors(items);
      })
      .catch(() => {
        if (!cancelled) setVendors([]);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    if (readOnly) return;
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy) return;
    if (!accessToken) {
      setError("Sign in is required to save telemetry.");
      return;
    }
    if (!form.code.trim() || !form.model.trim() || !form.imei.trim() || !form.validFrom) {
      setTab(!form.code.trim() || !form.model.trim() || !form.imei.trim() ? "identity" : "governance");
      setError("code, model, imei, and valid from are required.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const values = {
        ...form,
        code: form.code.trim().toUpperCase(),
        model: form.model.trim(),
        imei: form.imei.trim(),
        reason: form.reason || (mode === "edit" ? "Correction" : "New record"),
      };
      if (mode === "edit" && recordId) {
        await updateTelemetry(accessToken, recordId, values);
      } else {
        const createdId = await createTelemetry(accessToken, values);
        if (createdId) {
          await submitTelemetryIfDraft(accessToken, createdId, values.reason);
        }
      }
      window.location.assign("/masters/telemetry");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save telemetry.");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "create" ? "Create telemetry" : mode === "view" ? "View telemetry" : "Edit telemetry";

  return (
    <DummyMasterFormLayout
      listHref="/masters/telemetry"
      crumb="Telemetry"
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
        <p className="text-sm text-[var(--chrome-muted)]">Loading telemetry…</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {TAB_FIELDS[tab].map((field) => {
            const value = field.key === "status" ? masterStatusLabel(form.status) : form[field.key];
            const disabled = readOnly || field.readOnly;
            if (field.key === "vendorId") {
              return (
                <Field key={field.key} label="vendorId">
                  <input
                    className={fieldClass}
                    list="telemetry-device-vendors"
                    value={form.vendorId}
                    onChange={(event) => set("vendorId", event.target.value)}
                    placeholder="Pick a DEVICE vendor UUID"
                    disabled={disabled}
                  />
                  <datalist id="telemetry-device-vendors">
                    {vendors.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.code} — {item.name}
                      </option>
                    ))}
                  </datalist>
                </Field>
              );
            }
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
