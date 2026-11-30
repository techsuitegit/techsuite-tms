"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import { extraMasterBySlug, type ExtraRecord } from "@/app/ui/modules/masters/extra-masters";
import { masterStatusLabel } from "@/app/ui/modules/masters/master-status";

const TABS = [{ id: "basic", label: "Basic Data" }] as const;
const fieldClass = "app-auth-field px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-70";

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

export function ExtraMasterFormPage({
  slug,
  mode,
  recordId,
}: {
  slug: string;
  mode: "create" | "view" | "edit";
  recordId?: string;
}) {
  const config = extraMasterBySlug(slug);
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [form, setForm] = useState<Omit<ExtraRecord, "id">>(config?.empty ?? { code: "", status: "DRAFT" });
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(mode !== "create");
  const [error, setError] = useState<string | null>(null);
  const readOnly = mode === "view";

  useEffect(() => {
    setError(null);
    setBusy(false);
    if (!config) {
      setLoading(false);
      setError("Master was not found.");
      return;
    }
    if (mode === "create") {
      setForm({ ...config.empty });
      setLoading(false);
      return;
    }
    if (!hasHydrated) return;
    if (!recordId || !accessToken) {
      setLoading(false);
      setError(`Sign in is required to open this ${config.title}.`);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void config
      .get(accessToken, recordId)
      .then((record) => {
        if (cancelled) return;
        const { id: _id, ...values } = record;
        void _id;
        setForm(values);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : `Unable to load ${config.title}.`);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, config, hasHydrated, mode, recordId]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy) return;
    if (!config) {
      setError("Master was not found.");
      return;
    }
    if (!accessToken) {
      setError(`Sign in is required to save ${config.title}.`);
      return;
    }
    const missing = config.fields.find((field) => field.required && !String(form[field.key] ?? "").trim());
    if (missing) {
      setError(`${missing.label} is required.`);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const values = { ...form, code: form.code.trim().toUpperCase() };
      if (mode === "edit" && recordId) {
        await config.update(accessToken, recordId, values);
      } else {
        await config.create(accessToken, values);
      }
      window.location.assign(config.href);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : `Unable to save ${config.title}.`);
    } finally {
      setBusy(false);
    }
  }

  if (!config) {
    return <p className="px-4 py-10 text-sm text-[var(--chrome-muted)]">Master was not found.</p>;
  }

  const title =
    mode === "create" ? `Create ${config.title}` : mode === "view" ? `View ${config.title}` : `Edit ${config.title}`;

  return (
    <DummyMasterFormLayout
      listHref={config.href}
      crumb={config.title}
      title={title}
      mode={mode}
      recordId={recordId}
      tabs={TABS}
      tab="basic"
      onTab={() => undefined}
      onSubmit={onSubmit}
      error={error}
      busy={busy || loading}
    >
      {loading ? (
        <p className="text-sm text-[var(--chrome-muted)]">Loading {config.title}…</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {config.fields.map((field) => {
            const raw = field.key === "status" ? masterStatusLabel(form.status) : (form[field.key] ?? "");
            const disabled = readOnly || field.readOnly;
            if (field.type === "textarea") {
              return (
                <Field key={field.key} label={field.label} wide={field.wide}>
                  <textarea
                    className={`${fieldClass} min-h-[88px] resize-y`}
                    value={raw}
                    onChange={(event) => setForm((current) => ({ ...current, [field.key]: event.target.value }))}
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
                    value={raw}
                    onChange={(event) => setForm((current) => ({ ...current, [field.key]: event.target.value }))}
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
                  value={raw}
                  onChange={(event) => setForm((current) => ({ ...current, [field.key]: event.target.value }))}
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
