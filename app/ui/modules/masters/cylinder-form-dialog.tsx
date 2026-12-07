"use client";

import { Pencil, X } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import {
  EMPTY_CYLINDER,
  type CylinderRecord,
} from "@/app/ui/modules/masters/cylinder-data";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "physical", label: "Physical" },
  { id: "compliance", label: "Compliance" },
  { id: "movements", label: "Movements" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<CylinderRecord, "id">;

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
    { key: "code", label: "Code", required: true, placeholder: "CYL-5013" },
    { key: "serial", label: "serial", required: true, placeholder: "SN-RDT-5013" },
    { key: "rfid", label: "rfid", placeholder: "RFID-A1B5013" },
    { key: "materialId", label: "MaterialId", placeholder: "MAT-LPG" },
    { key: "shippingPointId", label: "shippingPointId", placeholder: "SP-1001" },
  ],
  physical: [
    {
      key: "size",
      label: "size",
      type: "select",
      options: ["9kg", "14kg", "19kg", "45kg", "90kg"],
    },
    { key: "tareKg", label: "tareKg", placeholder: "16.4" },
    { key: "fillCapacity", label: "fillCapacity", placeholder: "45" },
    {
      key: "valveType",
      label: "valveType",
      type: "select",
      options: ["POL", "QCC", "OPSO", "Handwheel"],
    },
  ],
  compliance: [
    { key: "requalificationDue", label: "requalificationDue", type: "date" },
    { key: "validFrom", label: "validFrom", type: "date" },
    { key: "validTo", label: "validTo", type: "date" },
  ],
  movements: [
    {
      key: "custodyState",
      label: "custodyState",
      type: "select",
      options: ["Full", "Empty", "In transit", "At plant", "At customer", "Quarantine"],
    },
    { key: "locationText", label: "locationText", placeholder: "Cage / bay / customer", wide: true },
  ],
  governance: [
    { key: "reason", label: "reason", placeholder: "Why this cylinder exists", wide: true },
    { key: "changeNote", label: "changeNote", type: "textarea", wide: true },
  ],
  system: [
    { key: "status", label: "status", type: "select", options: ["Active", "Inactive"] },
    { key: "versionNo", label: "versionNo", placeholder: "1" },
    { key: "externalId", label: "externalId", placeholder: "EXT-CYL-5013" },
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

type CylinderFormDialogProps = {
  open: boolean;
  mode: "create" | "view" | "edit";
  record: CylinderRecord | null;
  onClose: () => void;
  onEdit: () => void;
  onSave: (values: FormState) => void;
};

export function CylinderFormDialog({
  open,
  mode,
  record,
  onClose,
  onEdit,
  onSave,
}: CylinderFormDialogProps) {
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_CYLINDER);
  const readOnly = mode === "view";

  useEffect(() => {
    if (!open) return;
    setTab("identity");
    if (record) {
      const { id: _id, ...values } = record;
      void _id;
      setForm(values);
    } else {
      setForm({ ...EMPTY_CYLINDER });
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
    if (!form.code.trim() || !form.serial.trim()) {
      setTab("identity");
      return;
    }
    onSave({
      ...form,
      code: form.code.trim().toUpperCase(),
      serial: form.serial.trim().toUpperCase(),
    });
  }

  const title =
    mode === "create" ? "Create cylinder" : mode === "view" ? "View cylinder" : "Edit cylinder";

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
        aria-labelledby="cylinder-form-title"
        className="app-dialog-surface relative z-10 flex max-h-[min(92vh,900px)] w-full max-w-5xl flex-col overflow-hidden"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[color:var(--chrome-border)]/70 bg-[color-mix(in_srgb,var(--chrome-from)_62%,white)] px-5 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--chrome-muted)]">
              Masters · Cylinder
            </p>
            <h2
              id="cylinder-form-title"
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
