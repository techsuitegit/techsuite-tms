"use client";

import { ArrowLeft, Pencil } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { createDivision, listDivisions, type DivisionRecord } from "@/app/ui-services/ui-api-linkservice/divisions";
import {
  approveShippingPoint,
  createShippingPoint,
  getShippingPoint,
  rejectShippingPoint,
  submitShippingPoint,
  updateShippingPoint,
} from "@/app/ui-services/ui-api-linkservice/shipping-points";
import {
  EMPTY_SHIPPING_POINT,
  type ShippingPointRecord,
} from "@/app/ui/modules/masters/shipping-point-data";
import { masterStatusLabel } from "@/app/ui/modules/masters/master-status";

const LIST_HREF = "/masters/shipping-point";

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
    { key: "divisionId", label: "DivisionID", required: true, placeholder: "Create a division below" },
    { key: "type", label: "Type", type: "select", options: ["BULK_PLANT", "TERMINAL_RACK", "YARD", "CYLINDER_DEPOT"] },
    { key: "status", label: "Status" },
  ],
  location: [
    { key: "address", label: "Address", required: true, placeholder: "Manali, Chennai", wide: true },
    { key: "latitude", label: "Latitude", placeholder: "13.1667" },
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
    { key: "reason", label: "Reason", type: "select", options: ["Correction", "New record", "Regulatory update", "Commercial change"], wide: true },
    { key: "changeNote", label: "Changenote", type: "textarea", wide: true },
  ],
  system: [
    { key: "versionNo", label: "versionNo", placeholder: "1" },
    { key: "externalId", label: "externalId", placeholder: "EXT-RDT-01" },
    { key: "erpRef", label: "erpRef", placeholder: "ERP-SP-1001" },
    { key: "validFrom", label: "validFrom", type: "date", required: true },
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

function uniqueCode() {
  return `SP-${Date.now().toString(36).toUpperCase()}`;
}

function newCreateForm(): FormState {
  return {
    ...EMPTY_SHIPPING_POINT,
    code: uniqueCode(),
    validFrom: new Date().toISOString().slice(0, 10),
  };
}

type ShippingPointFormPageProps = {
  mode: "create" | "view" | "edit";
  recordId?: string;
};

export function ShippingPointFormPage({ mode, recordId }: ShippingPointFormPageProps) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [tab, setTab] = useState<TabId>("general");
  const [form, setForm] = useState<FormState>(EMPTY_SHIPPING_POINT);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(mode !== "create");
  const [error, setError] = useState<string | null>(null);
  const [divisions, setDivisions] = useState<DivisionRecord[]>([]);
  const [divisionCode, setDivisionCode] = useState("");
  const [divisionName, setDivisionName] = useState("");
  const [creatingDivision, setCreatingDivision] = useState(false);
  const readOnly = mode === "view";

  useEffect(() => {
    setTab("general");
    setError(null);
    setBusy(false);
    setDivisionCode("");
    setDivisionName("");
    if (mode === "create") {
      setForm(newCreateForm());
      setLoading(false);
      return;
    }
    if (!hasHydrated) return;
    if (!recordId || !accessToken) {
      setLoading(false);
      setError("Sign in is required to open this shipping point.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getShippingPoint(accessToken, recordId)
      .then((record) => {
        if (cancelled) return;
        const { id: _id, ...values } = record;
        void _id;
        setForm(values);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load shipping point.");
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
    void listDivisions(accessToken)
      .then((items) => {
        if (!cancelled) setDivisions(items);
      })
      .catch(() => {
        if (!cancelled) setDivisions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    if (readOnly) return;
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function onCreateDivision() {
    if (readOnly || creatingDivision) return;
    if (!accessToken) {
      setError("Sign in is required to create a division.");
      return;
    }
    if (!divisionCode.trim() || !divisionName.trim()) {
      setTab("general");
      setError("Division code and name are required.");
      return;
    }
    setError(null);
    setCreatingDivision(true);
    try {
      const created = await createDivision(accessToken, divisionCode.trim(), divisionName.trim());
      setDivisions((current) => {
        const without = current.filter((item) => item.id !== created.id);
        return [created, ...without];
      });
      set("divisionId", created.id);
      setDivisionCode("");
      setDivisionName("");
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Unable to create division.");
    } finally {
      setCreatingDivision(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy) return;
    if (!accessToken) {
      setError("Sign in is required to save shipping points.");
      return;
    }
    if (!form.code.trim() || !form.name.trim() || !form.divisionId.trim() || !form.address.trim() || !form.validFrom) {
      setTab(!form.code.trim() || !form.name.trim() || !form.divisionId.trim() ? "general" : !form.address.trim() ? "location" : "system");
      setError("Code, name, division ID, address, and valid from are required.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const values = {
        ...form,
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        address: form.address.trim(),
      };
      if (mode === "edit" && recordId) {
        await updateShippingPoint(accessToken, recordId, values);
      } else {
        await createShippingPoint(accessToken, values);
      }
      window.location.assign(LIST_HREF);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save shipping point.");
    } finally {
      setBusy(false);
    }
  }

  async function runStatusAction(kind: "submit" | "approve" | "reject") {
    if (!accessToken || !recordId || busy || loading) return;
    setError(null);
    setBusy(true);
    try {
      if (kind === "submit") {
        await submitShippingPoint(accessToken, recordId, form.reason || "New record");
      } else if (kind === "approve") {
        await approveShippingPoint(accessToken, recordId, form.changeNote || "Approved");
      } else {
        await rejectShippingPoint(accessToken, recordId, form.changeNote || form.reason || "Rejected");
      }
      const record = await getShippingPoint(accessToken, recordId);
      const { id: _id, ...values } = record;
      void _id;
      setForm(values);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Unable to update shipping point status.");
    } finally {
      setBusy(false);
    }
  }

  const title =
    mode === "create" ? "Create shipping point" : mode === "view" ? "View shipping point" : "Edit shipping point";

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <section className="app-surface-card flex min-h-0 flex-1 flex-col overflow-hidden p-0">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[color:var(--chrome-border)]/70 bg-[color-mix(in_srgb,var(--chrome-from)_62%,white)] px-5 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <a href={LIST_HREF} className="app-btn-secondary py-1.5">
              <ArrowLeft size={14} />
              Back
            </a>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--chrome-muted)]">
                Masters · Shipping Point
              </p>
              <h1
                id="shipping-point-form-title"
                className="mt-0.5 font-[family-name:var(--font-cormorant)] text-xl font-bold tracking-tight text-[var(--sidebar-text)]"
              >
                {title}
              </h1>
            </div>
          </div>
          {mode === "view" && recordId ? (
            <a href={`${LIST_HREF}/${recordId}/edit`} className="app-btn-secondary py-1 text-xs">
              <Pencil size={12} />
              Edit
            </a>
          ) : null}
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
            {error ? (
              <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
            ) : null}
            {loading ? (
              <p className="text-sm text-[var(--chrome-muted)]">Loading shipping point…</p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {TAB_FIELDS[tab].map((field) => {
                  const value = field.key === "status" ? masterStatusLabel(form.status) : form[field.key];
                  const fieldDisabled = readOnly || field.key === "status";
                  if (field.key === "divisionId") {
                    return (
                      <div key={field.key} className="sm:col-span-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="DivisionID" wide>
                          <input
                            className={fieldClass}
                            list="shipping-point-division-ids"
                            value={form.divisionId}
                            onChange={(event) => set("divisionId", event.target.value)}
                            placeholder="Type a division UUID or pick one"
                            required={field.required}
                            disabled={fieldDisabled}
                          />
                          <datalist id="shipping-point-division-ids">
                            {divisions.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.code} — {item.name}
                              </option>
                            ))}
                          </datalist>
                        </Field>
                        {readOnly ? null : (
                          <>
                            <Field label="New division code">
                              <input
                                className={fieldClass}
                                value={divisionCode}
                                onChange={(event) => setDivisionCode(event.target.value)}
                                placeholder="DIV-WEST"
                              />
                            </Field>
                            <Field label="New division name">
                              <input
                                className={fieldClass}
                                value={divisionName}
                                onChange={(event) => setDivisionName(event.target.value)}
                                placeholder="West Division"
                              />
                            </Field>
                            <div className="sm:col-span-2">
                              <button
                                type="button"
                                className="app-btn-secondary py-1.5"
                                onClick={() => void onCreateDivision()}
                                disabled={creatingDivision}
                              >
                                {creatingDivision ? "Creating division…" : "Create division ID"}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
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
          </div>

          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_42%,white)] px-5 py-3 sm:px-6">
            <a href={LIST_HREF} className="app-btn-secondary">
              Back
            </a>
            {recordId && form.status === "DRAFT" ? (
              <button
                type="button"
                className="app-btn-primary"
                disabled={busy || loading}
                onClick={() => void runStatusAction("submit")}
              >
                {busy ? "Submitting…" : "Submit"}
              </button>
            ) : null}
            {recordId && form.status === "PENDING" ? (
              <>
                <button
                  type="button"
                  className="app-btn-secondary"
                  disabled={busy || loading}
                  onClick={() => void runStatusAction("reject")}
                >
                  Reject
                </button>
                <button
                  type="button"
                  className="app-btn-primary"
                  disabled={busy || loading}
                  onClick={() => void runStatusAction("approve")}
                >
                  Approve
                </button>
              </>
            ) : null}
            {readOnly ? null : (
              <button type="submit" className="app-btn-primary" disabled={busy || loading}>
                {busy ? "Saving…" : mode === "create" ? "Create" : "Save"}
              </button>
            )}
          </footer>
        </form>
      </section>
    </div>
  );
}
