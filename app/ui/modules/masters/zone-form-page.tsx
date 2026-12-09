"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import {
  EMPTY_ZONE,
  ZONE_REASONS,
  ZONE_STATUSES,
  createZone,
  getZone,
  isForbiddenError,
  isStaleVersionError,
  listPublishedZones,
  submitZone,
  updateZone,
  validateZoneForm,
  type ZoneRecord,
} from "@/app/ui-services/ui-api-linkservice/zones";
import { invalidateZoneQueries } from "@/app/ui-services/state/mdm-query-store";
import { canWriteMasters } from "@/app/ui-services/state/mdm-write-access";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<ZoneRecord, "id">;
type FieldKey = keyof FormState;

const fieldClass = "app-auth-field px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-70";

function Field({
  label,
  htmlFor,
  required,
  error,
  wide,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`block min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--chrome-muted)]">
        {label}
        {required ? <span className="ml-0.5 text-red-600">*</span> : null}
      </label>
      {children}
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : null}
    </div>
  );
}

export function ZoneFormPage({ mode, recordId }: { mode: "create" | "view" | "edit"; recordId?: string }) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const role = useAuthStore((state) => state.user?.role);
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_ZONE);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(mode !== "create");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [forbidden, setForbidden] = useState(false);
  const pendingLocked = form.status === "PENDING" || form.status === "ARCHIVED";
  const canWrite = canWriteMasters(role, accessToken) && !forbidden && !pendingLocked;
  const readOnly = mode === "view" || pendingLocked;

  async function loadRecord(id: string, token: string) {
    const record = await getZone(token, id);
    const { id: _id, ...values } = record;
    void _id;
    setForm(values);
  }

  useEffect(() => {
    setTab("identity");
    setError(null);
    setToast(null);
    setFieldErrors({});
    setBusy(false);
    if (mode === "create") {
      setForm({ ...EMPTY_ZONE });
      setLoading(false);
      return;
    }
    if (!hasHydrated) return;
    if (!recordId || !accessToken) {
      setLoading(false);
      setError("Sign in is required to open this zone.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void loadRecord(recordId, accessToken)
      .catch((loadError) => {
        if (cancelled) return;
        if (isForbiddenError(loadError)) setForbidden(true);
        setError(loadError instanceof Error ? loadError.message : "Unable to load this zone.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated, mode, recordId]);

  useEffect(() => {
    if (!hasHydrated || !accessToken) return;
    void listPublishedZones(accessToken).catch(() => undefined);
  }, [accessToken, hasHydrated]);

  function firstInvalidTab(next: Partial<Record<FieldKey, string>>): TabId {
    if (next.code || next.name || next.description) return "identity";
    if (next.validFrom || next.validTo || next.reason || next.changeNote) return "governance";
    return "system";
  }

  async function persist(token: string, values: FormState) {
    if (mode !== "create" && recordId) {
      await updateZone(token, recordId, values);
      await loadRecord(recordId, token);
      setToast("Zone saved as DRAFT.");
      return recordId;
    }
    const createdId = await createZone(token, values);
    setToast("Zone saved as DRAFT.");
    if (createdId) {
      window.location.assign(`/masters/zones/${encodeURIComponent(createdId)}`);
    } else {
      window.location.assign("/masters/zones");
    }
    return createdId;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy || !canWrite) return;
    if (!accessToken) {
      setError("Sign in is required to save this zone.");
      return;
    }
    const nextErrors = validateZoneForm(form);
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setTab(firstInvalidTab(nextErrors));
      setError("Complete the mandatory fields before saving.");
      return;
    }
    const values: FormState = {
      ...form,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
    };
    setError(null);
    setToast(null);
    setBusy(true);
    try {
      await persist(accessToken, values);
      invalidateZoneQueries();
    } catch (saveError) {
      await handleMutationError(saveError, values);
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitForApproval() {
    if (readOnly || busy || !canWrite || !recordId || !accessToken) return;
    const nextErrors = validateZoneForm(form);
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setTab(firstInvalidTab(nextErrors));
      setError("Complete the mandatory fields before submitting.");
      return;
    }
    setError(null);
    setToast(null);
    setBusy(true);
    try {
      await updateZone(accessToken, recordId, {
        ...form,
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
      });
      await submitZone(accessToken, recordId, form.reason);
      invalidateZoneQueries();
      setToast("Zone submitted.");
      await loadRecord(recordId, accessToken);
    } catch (saveError) {
      await handleMutationError(saveError, form);
    } finally {
      setBusy(false);
    }
  }

  async function handleMutationError(saveError: unknown, values: FormState) {
    if (isForbiddenError(saveError)) {
      setForbidden(true);
      setError("You do not have permission to save this zone.");
    } else if (isStaleVersionError(saveError) && recordId && accessToken) {
      setError("record changed by another user");
      try {
        await loadRecord(recordId, accessToken);
        setFieldErrors({});
      } catch {
        setError("record changed by another user");
      }
    } else if (saveError instanceof MdmClientError && saveError.field && saveError.field in values) {
      setFieldErrors({ [saveError.field]: saveError.message });
      setError(saveError.message);
    } else {
      setError(saveError instanceof Error ? saveError.message : "Unable to save this zone.");
    }
  }

  const title = mode === "create" ? "New zone" : readOnly ? "View zone" : "Edit zone";
  const layoutMode = readOnly ? "view" : mode === "create" ? "create" : "edit";

  return (
    <DummyMasterFormLayout
      listHref="/masters/zones"
      crumb="Zone"
      title={title}
      mode={layoutMode}
      recordId={recordId}
      tabs={TABS}
      tab={tab}
      onTab={(id) => setTab(id as TabId)}
      onSubmit={onSubmit}
      error={error}
      toast={toast}
      busy={busy || loading}
      canWrite={canWrite && !readOnly}
      cancelLabel="Cancel"
      extraFooter={
        canWrite && !readOnly && recordId && form.status === "DRAFT" ? (
          <button type="button" className="app-btn-secondary" disabled={busy} onClick={() => void onSubmitForApproval()}>
            Submit
          </button>
        ) : null
      }
    >
      {loading ? (
        <p className="text-sm text-[var(--chrome-muted)]">Loading zone…</p>
      ) : tab === "identity" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Zone Code" htmlFor="code" required error={fieldErrors.code}>
            <input
              id="code"
              name="code"
              className={fieldClass}
              placeholder="Z-SOUTH"
              value={form.code}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))}
            />
          </Field>
          <Field label="Zone Name" htmlFor="name" required error={fieldErrors.name}>
            <input
              id="name"
              name="name"
              className={fieldClass}
              placeholder="South Zone"
              value={form.name}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            />
          </Field>
          <Field label="Description" htmlFor="description" error={fieldErrors.description} wide>
            <textarea
              id="description"
              name="description"
              className={`${fieldClass} min-h-[88px] resize-y`}
              placeholder="Geographical grouping of divisions."
              value={form.description}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
            />
          </Field>
        </div>
      ) : tab === "governance" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Valid From" htmlFor="validFrom" required error={fieldErrors.validFrom}>
            <input
              id="validFrom"
              name="validFrom"
              type="date"
              className={fieldClass}
              value={form.validFrom}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, validFrom: event.target.value }))}
            />
          </Field>
          <Field label="Valid To" htmlFor="validTo" error={fieldErrors.validTo}>
            <input
              id="validTo"
              name="validTo"
              type="date"
              className={fieldClass}
              value={form.validTo}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, validTo: event.target.value }))}
            />
          </Field>
          <Field label="Reason for Change" required error={fieldErrors.reason} wide>
            <div className="grid gap-2 sm:grid-cols-2">
              {ZONE_REASONS.map((option) => (
                <label key={option} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                  <input
                    type="radio"
                    name="reason"
                    value={option}
                    checked={form.reason === option}
                    disabled={readOnly}
                    onChange={() => setForm((current) => ({ ...current, reason: option }))}
                  />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </Field>
          <Field label="Change Note" htmlFor="changeNote" error={fieldErrors.changeNote} wide>
            <textarea
              id="changeNote"
              name="changeNote"
              className={`${fieldClass} min-h-[88px] resize-y`}
              value={form.changeNote}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, changeNote: event.target.value }))}
            />
          </Field>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Status" required error={fieldErrors.status} wide>
            <div className="grid gap-2 sm:grid-cols-2">
              {ZONE_STATUSES.map((option) => (
                <label key={option} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                  <input type="radio" name="status" value={option} checked={form.status === option} readOnly disabled />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </Field>
          <Field label="Version No." htmlFor="versionNo" required error={fieldErrors.versionNo}>
            <input id="versionNo" name="versionNo" className={fieldClass} value={form.versionNo} disabled />
          </Field>
          <Field label="External Id (SAP)" htmlFor="externalId" error={fieldErrors.externalId}>
            <input
              id="externalId"
              name="externalId"
              className={fieldClass}
              value={form.externalId}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, externalId: event.target.value }))}
            />
          </Field>
        </div>
      )}
    </DummyMasterFormLayout>
  );
}
