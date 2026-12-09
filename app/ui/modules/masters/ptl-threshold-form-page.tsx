"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import {
  EMPTY_PTL_THRESHOLD,
  PTL_BELOW_ACTIONS,
  PTL_BELOW_ACTION_LABELS,
  PTL_OVERRIDE_ROLES,
  PTL_REASONS,
  PTL_STATUSES,
  PTL_VEHICLE_CLASSES,
  createPtlThreshold,
  getPtlThreshold,
  isForbiddenError,
  isStaleVersionError,
  parseMinLoadPct,
  submitPtlThreshold,
  updatePtlThreshold,
  validatePtlThresholdForm,
  type PtlThresholdRecord,
} from "@/app/ui-services/ui-api-linkservice/ptl-thresholds";
import { invalidatePtlQueries } from "@/app/ui-services/state/mdm-query-store";
import { canWriteMasters } from "@/app/ui-services/state/mdm-write-access";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";

const TABS = [
  { id: "definition", label: "Definition" },
  { id: "enforcement", label: "Enforcement" },
  { id: "governance", label: "Governance" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<PtlThresholdRecord, "id">;
type FieldKey = keyof FormState;

const fieldClass = "app-auth-field px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-70";

function Field({
  label,
  htmlFor,
  required,
  error,
  note,
  wide,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  note?: string;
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
      {note ? <p className="mt-1 text-xs text-[var(--chrome-muted)]">{note}</p> : null}
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : null}
    </div>
  );
}

export function PtlThresholdFormPage({
  mode,
  recordId,
}: {
  mode: "create" | "view" | "edit";
  recordId?: string;
}) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const role = useAuthStore((state) => state.user?.role);
  const [tab, setTab] = useState<TabId>("definition");
  const [form, setForm] = useState<FormState>(EMPTY_PTL_THRESHOLD);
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
    const record = await getPtlThreshold(token, id);
    const { id: _id, ...values } = record;
    void _id;
    setForm(values);
  }

  useEffect(() => {
    setTab("definition");
    setError(null);
    setToast(null);
    setFieldErrors({});
    setBusy(false);
    if (mode === "create") {
      setForm({ ...EMPTY_PTL_THRESHOLD });
      setLoading(false);
      return;
    }
    if (!hasHydrated) return;
    if (!recordId || !accessToken) {
      setLoading(false);
      setError("Sign in is required to open this PTL threshold.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void loadRecord(recordId, accessToken)
      .catch((loadError) => {
        if (cancelled) return;
        if (isForbiddenError(loadError)) setForbidden(true);
        setError(loadError instanceof Error ? loadError.message : "Unable to load this PTL threshold.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated, mode, recordId]);

  function firstInvalidTab(next: Partial<Record<FieldKey, string>>): TabId {
    if (next.code || next.vehicleClass || next.minLoadPct) return "definition";
    if (next.belowAction || next.urgentExempt || next.overrideRole) return "enforcement";
    return "governance";
  }

  async function persist(token: string, values: FormState) {
    if (mode !== "create" && recordId) {
      await updatePtlThreshold(token, recordId, values);
      await loadRecord(recordId, token);
      setToast("PTL threshold saved as DRAFT.");
      return recordId;
    }
    const createdId = await createPtlThreshold(token, values);
    setToast("PTL threshold saved as DRAFT.");
    window.location.assign(
      createdId ? `/masters/ptl-thresholds/${encodeURIComponent(createdId)}` : "/masters/ptl-thresholds",
    );
    return createdId;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy || !canWrite) return;
    if (!accessToken) {
      setError("Sign in is required to save this PTL threshold.");
      return;
    }
    const nextErrors = validatePtlThresholdForm(form);
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setTab(firstInvalidTab(nextErrors));
      setError("Complete the mandatory fields before saving.");
      return;
    }
    const values: FormState = {
      ...form,
      code: form.code.trim().toUpperCase(),
      minLoadPct: String(parseMinLoadPct(form.minLoadPct)),
    };
    setError(null);
    setToast(null);
    setBusy(true);
    try {
      await persist(accessToken, values);
      invalidatePtlQueries();
    } catch (saveError) {
      await handleMutationError(saveError, values);
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitForApproval() {
    if (readOnly || busy || !canWrite || !recordId || !accessToken) return;
    const nextErrors = validatePtlThresholdForm(form);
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
      await updatePtlThreshold(accessToken, recordId, {
        ...form,
        code: form.code.trim().toUpperCase(),
        minLoadPct: String(parseMinLoadPct(form.minLoadPct)),
      });
      await submitPtlThreshold(accessToken, recordId, form.reason);
      invalidatePtlQueries();
      setToast("PTL threshold submitted.");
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
      setError("You do not have permission to save this PTL threshold.");
    } else if (isStaleVersionError(saveError) && recordId && accessToken) {
      setError("record changed by another user");
      try {
        await loadRecord(recordId, accessToken);
        setFieldErrors({});
      } catch {
        setError("record changed by another user");
      }
    } else if (saveError instanceof MdmClientError && saveError.field && saveError.field in values) {
      const field = saveError.field as FieldKey;
      setTab(firstInvalidTab({ [field]: saveError.message }));
      setFieldErrors({ [field]: saveError.message });
      setError(saveError.message);
    } else {
      setError(saveError instanceof Error ? saveError.message : "Unable to save this PTL threshold.");
    }
  }

  const title = mode === "create" ? "Create PTL rule" : readOnly ? "View PTL threshold" : "Edit PTL threshold";
  const layoutMode = readOnly ? "view" : mode === "create" ? "create" : "edit";

  return (
    <DummyMasterFormLayout
      listHref="/masters/ptl-thresholds"
      crumb="PTL Load Threshold"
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
        <p className="text-sm text-[var(--chrome-muted)]">Loading PTL threshold…</p>
      ) : tab === "definition" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Rule Code" htmlFor="code" required error={fieldErrors.code}>
            <input
              id="code"
              className={fieldClass}
              placeholder="PTL-LPG"
              value={form.code}
              disabled={readOnly}
              onBlur={() => setForm((current) => ({ ...current, code: current.code.trim().toUpperCase() }))}
              onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))}
            />
          </Field>
          <Field label="Vehicle Type" htmlFor="vehicleClass" required error={fieldErrors.vehicleClass}>
            <select
              id="vehicleClass"
              className={fieldClass}
              value={form.vehicleClass}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, vehicleClass: event.target.value }))}
            >
              {PTL_VEHICLE_CLASSES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Minimum Load %" htmlFor="minLoadPct" required error={fieldErrors.minLoadPct} note="1–100.">
            <input
              id="minLoadPct"
              className={fieldClass}
              inputMode="decimal"
              value={form.minLoadPct}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, minLoadPct: event.target.value }))}
            />
          </Field>
        </div>
      ) : tab === "enforcement" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Below threshold action" required error={fieldErrors.belowAction} wide>
            <div className="grid gap-2">
              {PTL_BELOW_ACTIONS.map((option) => (
                <label key={option} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                  <input
                    type="radio"
                    name="belowAction"
                    checked={form.belowAction === option}
                    disabled={readOnly}
                    onChange={() => setForm((current) => ({ ...current, belowAction: option }))}
                  />
                  <span>{PTL_BELOW_ACTION_LABELS[option]}</span>
                </label>
              ))}
            </div>
          </Field>
          <Field label="Urgent deliveries exempt" required error={fieldErrors.urgentExempt} wide>
            <div className="grid gap-2 sm:grid-cols-2">
              {[true, false].map((option) => (
                <label key={String(option)} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                  <input
                    type="radio"
                    name="urgentExempt"
                    checked={form.urgentExempt === option}
                    disabled={readOnly}
                    onChange={() => setForm((current) => ({ ...current, urgentExempt: option }))}
                  />
                  <span>{option ? "Yes" : "No"}</span>
                </label>
              ))}
            </div>
          </Field>
          <Field label="Override authority" required error={fieldErrors.overrideRole} wide>
            <div className="grid gap-2 sm:grid-cols-3">
              {PTL_OVERRIDE_ROLES.map((option) => (
                <label key={option} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                  <input
                    type="radio"
                    name="overrideRole"
                    checked={form.overrideRole === option}
                    disabled={readOnly}
                    onChange={() => setForm((current) => ({ ...current, overrideRole: option }))}
                  />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </Field>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Valid From" htmlFor="validFrom" required error={fieldErrors.validFrom}>
            <input
              id="validFrom"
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
              type="date"
              className={fieldClass}
              value={form.validTo}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, validTo: event.target.value }))}
            />
          </Field>
          <Field label="Reason for Change" required error={fieldErrors.reason} wide>
            <div className="grid gap-2 sm:grid-cols-2">
              {PTL_REASONS.map((option) => (
                <label key={option} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                  <input
                    type="radio"
                    name="reason"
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
              className={`${fieldClass} min-h-[88px] resize-y`}
              value={form.changeNote}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, changeNote: event.target.value }))}
            />
          </Field>
          <Field label="Status" required error={fieldErrors.status} wide>
            <div className="grid gap-2 sm:grid-cols-2">
              {PTL_STATUSES.map((option) => (
                <label key={option} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                  <input type="radio" name="status" value={option} checked={form.status === option} readOnly disabled />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </Field>
          <Field label="Version No." htmlFor="versionNo" required error={fieldErrors.versionNo}>
            <input id="versionNo" className={fieldClass} value={form.versionNo} disabled />
          </Field>
          <Field label="External Id (SAP)" htmlFor="externalId" error={fieldErrors.externalId}>
            <input
              id="externalId"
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
