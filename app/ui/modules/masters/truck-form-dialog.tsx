"use client";

import { Pencil, Plus, Trash2, X } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import {
  EMPTY_TRUCK,
  type TruckCompartment,
  type TruckRecord,
} from "@/app/ui/modules/masters/truck-data";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "assignment", label: "Assignment" },
  { id: "capacity", label: "Capacity" },
  { id: "restriction", label: "Restriction Parameters" },
  { id: "devices", label: "Devices" },
  { id: "compliance", label: "Compliance" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<TruckRecord, "id">;

const fieldClass = "app-auth-field px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-70";

type ScalarKey = Exclude<keyof FormState, "compartments">;

type FieldConfig = {
  key: ScalarKey;
  label: string;
  type?: "text" | "date" | "textarea" | "select";
  options?: string[];
  required?: boolean;
  placeholder?: string;
  wide?: boolean;
};

const TAB_FIELDS: Record<TabId, FieldConfig[]> = {
  identity: [
    { key: "code", label: "Code", required: true, placeholder: "TRK-4013" },
    { key: "plate", label: "plate", required: true, placeholder: "AB-4412" },
    { key: "vin", label: "vin", placeholder: "2FUPCSAK0N1234001" },
    { key: "make", label: "make", placeholder: "Freightliner" },
    { key: "model", label: "model", placeholder: "Cascadia" },
    { key: "modelYear", label: "modelYear", placeholder: "2023" },
    {
      key: "vehicleClass",
      label: "vehicleClass",
      type: "select",
      options: ["Tanker", "Tractor", "Straight", "Pup", "Super B"],
    },
  ],
  assignment: [
    { key: "shippingPointId", label: "shippingPointId", placeholder: "SP-1001" },
    { key: "costCentreId", label: "costCentreId", placeholder: "CC-2001" },
  ],
  capacity: [
    { key: "capacity", label: "capacity", placeholder: "42000" },
    { key: "capacityUomId", label: "capacityUomId", placeholder: "L" },
    { key: "gvwKg", label: "gvwKg", placeholder: "39500" },
    { key: "tareKg", label: "tareKg", placeholder: "12800" },
    { key: "heightM", label: "heightM", placeholder: "3.80" },
    { key: "lengthM", label: "lengthM", placeholder: "14.20" },
  ],
  restriction: [
    { key: "hazmatClass", label: "hazmatClass", placeholder: "3" },
    {
      key: "axleConfig",
      label: "axleConfig",
      type: "select",
      options: ["4x2", "6x2", "6x4", "8x4"],
    },
    { key: "ptlMinPct", label: "ptlMinPct", placeholder: "85" },
  ],
  devices: [{ key: "gpsDeviceId", label: "gpsDeviceId", placeholder: "GPS-RDT-01" }],
  compliance: [
    { key: "insuranceExpiry", label: "insuranceExpiry", type: "date" },
    { key: "fitnessExpiry", label: "fitnessExpiry", type: "date" },
    { key: "permitExpiry", label: "permitExpiry", type: "date" },
    { key: "validFrom", label: "validFrom", type: "date" },
    { key: "validTo", label: "validTo", type: "date" },
  ],
  governance: [{ key: "changeNote", label: "changeNote", type: "textarea", wide: true }],
  system: [
    { key: "status", label: "status", type: "select", options: ["Active", "Inactive"] },
    { key: "versionNo", label: "versionNo", placeholder: "1" },
    { key: "externalId", label: "externalId", placeholder: "EXT-TRK-4013" },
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

type TruckFormDialogProps = {
  open: boolean;
  mode: "create" | "view" | "edit";
  record: TruckRecord | null;
  onClose: () => void;
  onEdit: () => void;
  onSave: (values: FormState) => void;
};

export function TruckFormDialog({
  open,
  mode,
  record,
  onClose,
  onEdit,
  onSave,
}: TruckFormDialogProps) {
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_TRUCK);
  const readOnly = mode === "view";

  useEffect(() => {
    if (!open) return;
    setTab("identity");
    if (record) {
      const { id: _id, ...values } = record;
      void _id;
      setForm({
        ...values,
        compartments: values.compartments.length
          ? values.compartments.map((item) => ({ ...item }))
          : [{ materialId: "", volume: "" }],
      });
    } else {
      setForm({
        ...EMPTY_TRUCK,
        compartments: [{ materialId: "", volume: "" }],
      });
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

  function set<K extends ScalarKey>(key: K, value: FormState[K]) {
    if (readOnly) return;
    setForm((current) => ({ ...current, [key]: value }));
  }

  function setCompartment(index: number, key: keyof TruckCompartment, value: string) {
    if (readOnly) return;
    setForm((current) => ({
      ...current,
      compartments: current.compartments.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [key]: value } : item,
      ),
    }));
  }

  function addCompartment() {
    if (readOnly) return;
    setForm((current) => ({
      ...current,
      compartments: [...current.compartments, { materialId: "", volume: "" }],
    }));
  }

  function removeCompartment(index: number) {
    if (readOnly) return;
    setForm((current) => ({
      ...current,
      compartments:
        current.compartments.length <= 1
          ? [{ materialId: "", volume: "" }]
          : current.compartments.filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly) return;
    if (!form.code.trim() || !form.plate.trim()) {
      setTab("identity");
      return;
    }
    onSave({
      ...form,
      code: form.code.trim().toUpperCase(),
      plate: form.plate.trim().toUpperCase(),
      compartments: form.compartments.filter((item) => item.materialId.trim() || item.volume.trim()),
    });
  }

  const title = mode === "create" ? "Create truck" : mode === "view" ? "View truck" : "Edit truck";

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
        aria-labelledby="truck-form-title"
        className="app-dialog-surface relative z-10 flex max-h-[min(92vh,900px)] w-full max-w-5xl flex-col overflow-hidden"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[color:var(--chrome-border)]/70 bg-[color-mix(in_srgb,var(--chrome-from)_62%,white)] px-5 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--chrome-muted)]">
              Masters · Truck
            </p>
            <h2
              id="truck-form-title"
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
                        onChange={(event) => set(field.key, event.target.value)}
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
                      onChange={(event) => set(field.key, event.target.value)}
                      placeholder={field.placeholder}
                      required={field.required}
                      disabled={readOnly}
                    />
                  </Field>
                );
              })}
            </div>

            {tab === "capacity" ? (
              <div className="mt-5 rounded-2xl border border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_35%,white)] p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--chrome-muted)]">
                    compartments[]
                  </p>
                  {readOnly ? null : (
                    <button type="button" className="app-btn-secondary py-1 text-xs" onClick={addCompartment}>
                      <Plus size={12} />
                      Add
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  {form.compartments.map((item, index) => (
                    <div key={`compartment-${index}`} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                      <input
                        className={fieldClass}
                        value={item.materialId}
                        onChange={(event) => setCompartment(index, "materialId", event.target.value)}
                        placeholder="compartments[].materialId"
                        disabled={readOnly}
                      />
                      <input
                        className={fieldClass}
                        value={item.volume}
                        onChange={(event) => setCompartment(index, "volume", event.target.value)}
                        placeholder="compartments[].volume"
                        disabled={readOnly}
                      />
                      {readOnly ? null : (
                        <button
                          type="button"
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-red-500 hover:bg-red-50"
                          aria-label="Remove compartment"
                          onClick={() => removeCompartment(index)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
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
