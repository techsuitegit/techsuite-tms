"use client";

import { Pencil, X } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import {
  EMPTY_MATERIAL,
  type MaterialRecord,
} from "@/app/ui/modules/masters/material-data";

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
    { key: "reason", label: "reason", placeholder: "Why this material exists", wide: true },
    { key: "changeNote", label: "changeNote", type: "textarea", wide: true },
  ],
  system: [
    { key: "validFrom", label: "validFrom", type: "date" },
    { key: "validTo", label: "validTo", type: "date" },
    { key: "status", label: "status", type: "select", options: ["Active", "Inactive"] },
    { key: "versionNo", label: "versionNo", placeholder: "1" },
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

type MaterialFormDialogProps = {
  open: boolean;
  mode: "create" | "view" | "edit";
  record: MaterialRecord | null;
  onClose: () => void;
  onEdit: () => void;
  onSave: (values: FormState) => void;
};

export function MaterialFormDialog({
  open,
  mode,
  record,
  onClose,
  onEdit,
  onSave,
}: MaterialFormDialogProps) {
  const [tab, setTab] = useState<TabId>("basic");
  const [form, setForm] = useState<FormState>(EMPTY_MATERIAL);
  const readOnly = mode === "view";
  const codeLocked = mode !== "create";

  useEffect(() => {
    if (!open) return;
    setTab("basic");
    if (record) {
      const { id: _id, ...values } = record;
      void _id;
      setForm(values);
    } else {
      setForm({ ...EMPTY_MATERIAL });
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
    if (key === "code" && codeLocked) return;
    setForm((current) => ({ ...current, [key]: value }));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly) return;
    if (!form.code.trim() || !form.name.trim()) {
      setTab("basic");
      return;
    }
    onSave({
      ...form,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
    });
  }

  const title =
    mode === "create" ? "Create material" : mode === "view" ? "View material" : "Edit material";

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
        aria-labelledby="material-form-title"
        className="app-dialog-surface relative z-10 flex max-h-[min(92vh,900px)] w-full max-w-5xl flex-col overflow-hidden"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[color:var(--chrome-border)]/70 bg-[color-mix(in_srgb,var(--chrome-from)_62%,white)] px-5 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--chrome-muted)]">
              Masters · Material
            </p>
            <h2
              id="material-form-title"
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
                const locked = readOnly || (field.lockAfterSave && codeLocked);
                if (field.type === "textarea") {
                  return (
                    <Field key={field.key} label={field.label} wide={field.wide}>
                      <textarea
                        className={`${fieldClass} min-h-[88px] resize-y`}
                        value={value}
                        onChange={(event) => set(field.key, event.target.value as FormState[typeof field.key])}
                        placeholder={field.placeholder}
                        disabled={locked}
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
                        disabled={locked}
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
                      disabled={locked}
                    />
                    {field.lockAfterSave && codeLocked ? (
                      <span className="mt-1 block text-[11px] text-[var(--chrome-muted)]">
                        SAP Material Number. Locked after first save.
                      </span>
                    ) : null}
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
