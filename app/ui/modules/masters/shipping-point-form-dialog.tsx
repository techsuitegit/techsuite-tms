"use client";

import { Pencil, X } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import {
  EMPTY_SHIPPING_POINT,
  type ShippingPointRecord,
} from "@/app/ui/modules/masters/shipping-point-data";

const TABS = [
  { id: "general", label: "General" },
  { id: "location", label: "Location" },
  { id: "operations", label: "Operations" },
  { id: "compliance", label: "Compliance" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<ShippingPointRecord, "id">;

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
  general: [
    { key: "code", label: "Code", required: true, placeholder: "SP-1006" },
    { key: "name", label: "Name", required: true, placeholder: "Terminal name" },
    { key: "divisionId", label: "DivisionID", required: true, placeholder: "DIV-WEST" },
    {
      key: "type",
      label: "Type",
      type: "select",
      options: ["Terminal", "Hub", "Depot", "Plant", "Rack", "Yard", "Transfer"],
    },
    { key: "status", label: "Status", type: "select", options: ["Active", "Inactive"] },
  ],
  location: [
    { key: "latitude", label: "Latitude", placeholder: "52.2681" },
    { key: "longitude", label: "Longitude", placeholder: "-113.8112" },
    { key: "geofenceRadiusM", label: "GeofenceRadiusM", placeholder: "250" },
  ],
  operations: [
    { key: "openingHours", label: "OpeningHours", placeholder: "06:00 – 22:00" },
    { key: "loadingBays", label: "LoadingBays", placeholder: "4" },
    { key: "loadingRateLpm", label: "LoadingRateLpm", placeholder: "720" },
    { key: "midShiftReload", label: "midShiftReload", type: "select", options: ["Yes", "No"] },
    { key: "productStocked", label: "productStocked", placeholder: "Diesel, Gasoline", wide: true },
    { key: "leadDispatcherPhone", label: "LeadDispatcherPhone", placeholder: "+1 403 555 1001" },
  ],
  compliance: [
    { key: "hasmatClass", label: "hasmatClass", placeholder: "3" },
    { key: "permitNo", label: "permitNo", placeholder: "AB-SP-4412" },
    { key: "permitExpiry", label: "permitExpiry", type: "date" },
  ],
  governance: [
    { key: "reason", label: "Reason", placeholder: "Why this record exists", wide: true },
    { key: "changeNote", label: "Changenote", type: "textarea", wide: true },
  ],
  system: [
    { key: "versionNo", label: "versionNo", placeholder: "1" },
    { key: "externalId", label: "externalId", placeholder: "EXT-RDT-01" },
    { key: "erpRef", label: "erpRef", placeholder: "ERP-SP-1001" },
    { key: "validFrom", label: "validFrom", type: "date" },
    { key: "validTo", label: "validTo", type: "date" },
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

type ShippingPointFormDialogProps = {
  open: boolean;
  mode: "create" | "view" | "edit";
  record: ShippingPointRecord | null;
  onClose: () => void;
  onEdit: () => void;
  onSave: (values: FormState) => void;
};

export function ShippingPointFormDialog({
  open,
  mode,
  record,
  onClose,
  onEdit,
  onSave,
}: ShippingPointFormDialogProps) {
  const [tab, setTab] = useState<TabId>("general");
  const [form, setForm] = useState<FormState>(EMPTY_SHIPPING_POINT);
  const readOnly = mode === "view";

  useEffect(() => {
    if (!open) return;
    setTab("general");
    if (record) {
      const { id: _id, ...values } = record;
      void _id;
      setForm(values);
    } else {
      setForm({ ...EMPTY_SHIPPING_POINT });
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
      setTab("general");
      return;
    }
    onSave({
      ...form,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
    });
  }

  const title =
    mode === "create" ? "Create shipping point" : mode === "view" ? "View shipping point" : "Edit shipping point";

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
        aria-labelledby="shipping-point-form-title"
        className="app-dialog-surface relative z-10 flex max-h-[min(92vh,900px)] w-full max-w-5xl flex-col overflow-hidden"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[color:var(--chrome-border)]/70 bg-[color-mix(in_srgb,var(--chrome-from)_62%,white)] px-5 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--chrome-muted)]">
              Masters · Shipping Point
            </p>
            <h2
              id="shipping-point-form-title"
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
