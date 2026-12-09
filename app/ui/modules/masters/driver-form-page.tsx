"use client";

import { Lock } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import {
  DRIVER_REASONS,
  DRIVER_STATUSES,
  EMPTY_DRIVER,
  SAFETY_NOTE,
  createDriver,
  displayExperienceYears,
  getDriver,
  isDlDuplicateError,
  isForbiddenError,
  isPiiMasked,
  isStaleVersionError,
  listPublishedShippingPoints,
  updateDriver,
  validateDriverForm,
  type DriverLookup,
  type DriverRecord,
} from "@/app/ui-services/ui-api-linkservice/drivers";
import { invalidateDriverQueries } from "@/app/ui-services/state/mdm-query-store";
import { canWriteMasters } from "@/app/ui-services/state/mdm-write-access";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import { ExpiryPill } from "@/app/ui/modules/masters/expiry-pill";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "licence", label: "Licence" },
  { id: "hazardous", label: "Hazardous Goods" },
  { id: "assignment", label: "Assignment" },
  { id: "governance", label: "Governance" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<DriverRecord, "id">;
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

function MaskedInput({
  id,
  name,
  value,
  disabled,
  onChange,
}: {
  id: string;
  name: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const masked = isPiiMasked(value);
  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        className={`${fieldClass} ${masked ? "pr-9" : ""}`}
        value={value}
        disabled={disabled || masked}
        title={masked ? "Requires mdm.driver.pii.read" : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {masked ? (
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--chrome-muted)]" title="Requires mdm.driver.pii.read">
          <Lock size={14} />
        </span>
      ) : null}
    </div>
  );
}

export function DriverFormPage({ mode, recordId }: { mode: "create" | "view" | "edit"; recordId?: string }) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const role = useAuthStore((state) => state.user?.role);
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_DRIVER);
  const [terminals, setTerminals] = useState<DriverLookup[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(mode !== "create");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [clearedNote, setClearedNote] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [forbidden, setForbidden] = useState(false);
  const pendingLocked = form.status === "PENDING" || form.status === "ARCHIVED";
  const canWrite = canWriteMasters(role, accessToken) && !forbidden && !pendingLocked;
  const readOnly = mode === "view" || pendingLocked;
  const saved = Boolean(recordId);

  async function loadRecord(id: string, token: string, lookups: DriverLookup[]) {
    const record = await getDriver(token, id, lookups);
    const { id: _id, ...values } = record;
    void _id;
    setForm(values);
    setClearedNote(false);
  }

  useEffect(() => {
    setTab("identity");
    setError(null);
    setToast(null);
    setFieldErrors({});
    setBusy(false);
    setClearedNote(false);
    if (mode === "create") {
      setForm({ ...EMPTY_DRIVER });
      setLoading(false);
    }
    if (!hasHydrated || !accessToken) {
      if (mode !== "create") {
        setLoading(false);
        setError("Sign in is required to open this driver.");
      }
      return;
    }
    let cancelled = false;
    void listPublishedShippingPoints(accessToken)
      .then(async (lookups) => {
        if (cancelled) return;
        setTerminals(lookups);
        if (mode === "create" || !recordId) return;
        setLoading(true);
        await loadRecord(recordId, accessToken, lookups);
      })
      .catch((loadError) => {
        if (cancelled) return;
        if (isForbiddenError(loadError)) setForbidden(true);
        setError(loadError instanceof Error ? loadError.message : "Unable to load this driver.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated, mode, recordId]);

  function firstInvalidTab(next: Partial<Record<FieldKey, string>>): TabId {
    if (next.code || next.name || next.phone || next.homeShippingPointId) return "identity";
    if (next.dlNumber || next.dlValidTo || next.dlClass || next.firstLicensedOn) return "licence";
    if (next.hazEndorsed || next.hazEndorsementRef || next.hazEndorsementTo) return "hazardous";
    if (next.hosRulesetCode) return "assignment";
    return "governance";
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy || !canWrite) return;
    if (!accessToken) {
      setError("Sign in is required to save this driver.");
      return;
    }
    const nextErrors = validateDriverForm(form);
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setTab(firstInvalidTab(nextErrors));
      setError("Complete the mandatory fields before saving.");
      return;
    }
    setError(null);
    setToast(null);
    setBusy(true);
    try {
      if (mode !== "create" && recordId) {
        await updateDriver(accessToken, recordId, form);
        await loadRecord(recordId, accessToken, terminals);
        setToast("Driver saved as DRAFT.");
      } else {
        const createdId = await createDriver(accessToken, form);
        setToast("Driver saved as DRAFT.");
        window.location.assign(createdId ? `/masters/drivers/${encodeURIComponent(createdId)}` : "/masters/drivers");
      }
      invalidateDriverQueries();
    } catch (saveError) {
      if (isForbiddenError(saveError)) {
        setForbidden(true);
        setError("You do not have permission to save this driver.");
      } else if (isStaleVersionError(saveError) && recordId) {
        setError("record changed by another user");
        try {
          await loadRecord(recordId, accessToken, terminals);
          setFieldErrors({});
        } catch {
          setError("record changed by another user");
        }
      } else if (isDlDuplicateError(saveError)) {
        setTab("licence");
        setFieldErrors({ dlNumber: saveError instanceof Error ? saveError.message : "Licence Number already exists." });
        setError(saveError instanceof Error ? saveError.message : "Licence Number already exists.");
      } else if (saveError instanceof MdmClientError && saveError.field && saveError.field in form) {
        const field = saveError.field as FieldKey;
        setTab(firstInvalidTab({ [field]: saveError.message }));
        setFieldErrors({ [field]: saveError.message });
        setError(saveError.message);
      } else {
        setError(saveError instanceof Error ? saveError.message : "Unable to save this driver.");
      }
    } finally {
      setBusy(false);
    }
  }

  function setHazEndorsed(value: "yes" | "no") {
    if (value === "no" && (form.hazEndorsementRef || form.hazEndorsementTo)) setClearedNote(true);
    else setClearedNote(false);
    setForm((current) => ({
      ...current,
      hazEndorsed: value,
      hazEndorsementRef: value === "no" ? "" : current.hazEndorsementRef,
      hazEndorsementTo: value === "no" ? "" : current.hazEndorsementTo,
    }));
  }

  const title = mode === "create" ? "New driver" : readOnly ? "View driver" : "Edit driver";
  const layoutMode = readOnly ? "view" : mode === "create" ? "create" : "edit";
  const blocks = form.dispatchBlocks;

  return (
    <>
      {blocks.length ? (
        <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
          <p className="font-semibold">Dispatch blocks</p>
          <ul className="mt-1 list-disc pl-5">
            {blocks.map((block) => (
              <li key={`${block.code}-${block.field}`}>{block.message}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <DummyMasterFormLayout
        listHref="/masters/drivers"
        crumb="Driver"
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
      >
        {loading ? (
          <p className="text-sm text-[var(--chrome-muted)]">Loading driver…</p>
        ) : tab === "identity" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Driver Code" htmlFor="code" required error={fieldErrors.code}>
              <input
                id="code"
                name="code"
                className={fieldClass}
                value={form.code}
                disabled={readOnly || saved}
                onBlur={() => setForm((current) => ({ ...current, code: current.code.trim().toUpperCase() }))}
                onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))}
              />
            </Field>
            <Field label="Driver Name" htmlFor="name" required error={fieldErrors.name}>
              <input
                id="name"
                name="name"
                className={fieldClass}
                value={form.name}
                disabled={readOnly}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              />
            </Field>
            <Field label="Mobile" htmlFor="phone" required error={fieldErrors.phone}>
              <MaskedInput
                id="phone"
                name="phone"
                value={form.phone}
                disabled={readOnly}
                onChange={(value) => setForm((current) => ({ ...current, phone: value }))}
              />
            </Field>
            <Field label="Home Terminal" htmlFor="homeShippingPointId" required error={fieldErrors.homeShippingPointId}>
              <select
                id="homeShippingPointId"
                name="homeShippingPointId"
                className={fieldClass}
                value={form.homeShippingPointId}
                disabled={readOnly}
                onChange={(event) => setForm((current) => ({ ...current, homeShippingPointId: event.target.value }))}
              >
                <option value="">Select a published shipping point</option>
                {terminals.map((terminal) => (
                  <option key={terminal.id} value={terminal.id}>
                    {terminal.code} · {terminal.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        ) : tab === "licence" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Licence Number" htmlFor="dlNumber" required error={fieldErrors.dlNumber} note={SAFETY_NOTE}>
              <MaskedInput
                id="dlNumber"
                name="dlNumber"
                value={form.dlNumber}
                disabled={readOnly}
                onChange={(value) => setForm((current) => ({ ...current, dlNumber: value }))}
              />
            </Field>
            <Field label="Licence Valid To" htmlFor="dlValidTo" required error={fieldErrors.dlValidTo} note={SAFETY_NOTE}>
              <div className="flex items-center gap-2">
                <input
                  id="dlValidTo"
                  name="dlValidTo"
                  type="date"
                  className={fieldClass}
                  value={form.dlValidTo}
                  disabled={readOnly}
                  onChange={(event) => setForm((current) => ({ ...current, dlValidTo: event.target.value }))}
                />
                <ExpiryPill value={form.dlValidTo} />
              </div>
            </Field>
            <Field
              label="Licence Class"
              htmlFor="dlClass"
              error={fieldErrors.dlClass}
              note={`${SAFETY_NOTE} Helper: as printed on the licence; not validated.`}
            >
              <input
                id="dlClass"
                name="dlClass"
                className={fieldClass}
                value={form.dlClass}
                disabled={readOnly}
                onChange={(event) => setForm((current) => ({ ...current, dlClass: event.target.value }))}
              />
            </Field>
            <Field label="First Licensed On" htmlFor="firstLicensedOn" error={fieldErrors.firstLicensedOn}>
              <input
                id="firstLicensedOn"
                name="firstLicensedOn"
                type="date"
                className={fieldClass}
                value={form.firstLicensedOn}
                disabled={readOnly}
                onChange={(event) => setForm((current) => ({ ...current, firstLicensedOn: event.target.value }))}
              />
            </Field>
            <Field label="Experience (years)" htmlFor="experienceYears">
              <input
                id="experienceYears"
                name="experienceYears"
                className={fieldClass}
                value={displayExperienceYears(form.experienceYears)}
                readOnly
                disabled
              />
            </Field>
          </div>
        ) : tab === "hazardous" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Hazardous Goods Endorsement" required error={fieldErrors.hazEndorsed} note={SAFETY_NOTE} wide>
              <div className="grid gap-2 sm:grid-cols-2">
                {(["yes", "no"] as const).map((option) => (
                  <label key={option} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                    <input
                      type="radio"
                      name="hazEndorsed"
                      value={option}
                      checked={form.hazEndorsed === option}
                      disabled={readOnly}
                      onChange={() => setHazEndorsed(option)}
                    />
                    <span>{option === "yes" ? "Yes" : "No"}</span>
                  </label>
                ))}
              </div>
              {clearedNote ? (
                <p className="mt-2 text-xs text-[var(--chrome-muted)]">
                  Endorsement Certificate Ref and Endorsement Valid To have been cleared.
                </p>
              ) : null}
            </Field>
            {form.hazEndorsed === "yes" ? (
              <>
                <Field label="Endorsement Certificate Ref" htmlFor="hazEndorsementRef" required error={fieldErrors.hazEndorsementRef} note={SAFETY_NOTE}>
                  <input
                    id="hazEndorsementRef"
                    name="hazEndorsementRef"
                    className={fieldClass}
                    value={form.hazEndorsementRef}
                    disabled={readOnly}
                    onChange={(event) => setForm((current) => ({ ...current, hazEndorsementRef: event.target.value }))}
                  />
                </Field>
                <Field label="Endorsement Valid To" htmlFor="hazEndorsementTo" required error={fieldErrors.hazEndorsementTo} note={SAFETY_NOTE}>
                  <div className="flex items-center gap-2">
                    <input
                      id="hazEndorsementTo"
                      name="hazEndorsementTo"
                      type="date"
                      className={fieldClass}
                      value={form.hazEndorsementTo}
                      disabled={readOnly}
                      onChange={(event) => setForm((current) => ({ ...current, hazEndorsementTo: event.target.value }))}
                    />
                    <ExpiryPill value={form.hazEndorsementTo} />
                  </div>
                </Field>
              </>
            ) : null}
          </div>
        ) : tab === "assignment" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              label="HOS Ruleset"
              htmlFor="hosRulesetCode"
              error={fieldErrors.hosRulesetCode}
              note="Recorded for a later hours-of-service module; nothing in this release reads it."
              wide
            >
              <input
                id="hosRulesetCode"
                name="hosRulesetCode"
                className={fieldClass}
                value={form.hosRulesetCode}
                disabled={readOnly}
                onChange={(event) => setForm((current) => ({ ...current, hosRulesetCode: event.target.value }))}
              />
            </Field>
          </div>
        ) : (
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
                {DRIVER_REASONS.map((option) => (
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
            <Field label="Status" required error={fieldErrors.status} wide>
              <div className="grid gap-2 sm:grid-cols-2">
                {DRIVER_STATUSES.map((option) => (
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
            <Field label="External Id (SAP)" htmlFor="externalId">
              <input id="externalId" name="externalId" className={fieldClass} value={form.externalId} disabled />
            </Field>
            <Field label="Is Active" required wide>
              <div className="grid gap-2 sm:grid-cols-2">
                {[true, false].map((option) => (
                  <label key={String(option)} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                    <input
                      type="radio"
                      name="isActive"
                      checked={form.isActive === option}
                      disabled={readOnly}
                      onChange={() => setForm((current) => ({ ...current, isActive: option }))}
                    />
                    <span>{option ? "Yes" : "No"}</span>
                  </label>
                ))}
              </div>
            </Field>
          </div>
        )}
      </DummyMasterFormLayout>
    </>
  );
}
