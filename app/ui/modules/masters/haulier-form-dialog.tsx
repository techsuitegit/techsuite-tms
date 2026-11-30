"use client";

import { Pencil, X } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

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
      options: ["Bulk tanker", "Bobtail", "Tractor", "Cylinder truck"],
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
      options: ["Per litre", "Per km", "Per hour", "Per trip"],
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
    { key: "reason", label: "reason", placeholder: "Why this haulier is contracted", wide: true },
    { key: "changeNote", label: "changeNote", type: "textarea", wide: true },
  ],
  system: [
    { key: "status", label: "status", type: "select", options: ["Active", "Inactive"] },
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

type HaulierFormDialogProps = {
  open: boolean;
  mode: "create" | "view" | "edit";
  record: HaulierRecord | null;
  onClose: () => void;
  onEdit: () => void;
  onSave: (values: FormState) => void;
};

export function HaulierFormDialog({
  open,
  mode,
  record,
  onClose,
  onEdit,
  onSave,
}: HaulierFormDialogProps) {
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_HAULIER);
  const readOnly = mode === "view";

  useEffect(() => {
    if (!open) return;
    setTab("identity");
    if (record) {
      const { id: _id, ...values } = record;
      void _id;
      setForm(values);
    } else {
      setForm({ ...EMPTY_HAULIER });
    }
  }, [open, record]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    if (readOnly) return;
    setForm((current) => ({ ...current, [key]: value }));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly) return;
    if (!form.code.trim() || !form.name.trim()) {
      setTab("identity");
      return;
    }
    onSave({
      ...form,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
    });
  }

  const title =
    mode === "create" ? "Create haulier" : mode === "view" ? "View haulier" : "Edit haulier";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <button
        type="button"
        className="absolute inset-0 bg-slate-900/35 backdrop-blur-[2px]"
        aria-label="Close dialog"
        onClick={onClose}
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="haulier-form-title"
        className="app-dialog-surface relative z-10 flex max-h-[min(92vh,900px)] w-full max-w-5xl flex-col overflow-hidden"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[color:var(--chrome-border)]/70 bg-[color-mix(in_srgb,var(--chrome-from)_62%,white)] px-5 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--chrome-muted)]">
              Masters · Haulier
            </p>
            <h2
              id="haulier-form-title"
              className="mt-0.5 font-[family-name:var(--font-cormorant)] text-xl font-bold tracking-tight text-[var(--sidebar-text)]"
            >
              {title}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {mode === "view" ? (
              <button type="button" className="app-btn-secondary py-1 text-xs" onClick={onEdit}>
                <Pencil size={12} />
                Edit
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-[var(--chrome-muted)] transition-colors hover:bg-white/70 hover:text-[var(--sidebar-text)]"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_40%,white)] px-3 py-2 sm:px-5">
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`shrink-0 rounded-xl px-3 py-2 text-[13px] font-semibold transition-all ${
                  active
                    ? "bg-white text-[var(--sidebar-text)] shadow-sm ring-1 ring-[color:var(--chrome-border)]/80"
                    : "text-[var(--chrome-muted)] hover:bg-white/50 hover:text-[var(--sidebar-text)]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={onSubmit}>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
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
          </div>

          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_42%,white)] px-5 py-3 sm:px-6">
            {readOnly ? (
              <button type="button" className="app-btn-secondary" onClick={onClose}>
                Close
              </button>
            ) : (
              <>
                <button type="button" className="app-btn-secondary" onClick={onClose}>
                  Cancel
                </button>
                <button type="submit" className="app-btn-primary">
                  {mode === "create" ? "Create" : "Save"}
                </button>
              </>
            )}
          </footer>
        </form>
      </section>
    </div>
  );
}
