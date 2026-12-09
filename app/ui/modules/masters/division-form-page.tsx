"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import {
  DIVISION_COUNTRIES,
  DIVISION_LANGUAGES,
  DIVISION_REASONS,
  DIVISION_REGIONS,
  DIVISION_STANDARD_METHODS,
  DIVISION_STATUSES,
  DIVISION_TIME_ZONES,
  EMPTY_DIVISION,
  createDivisionRecord,
  getDivision,
  isForbiddenError,
  isStaleVersionError,
  listPublishedLegalEntities,
  listPublishedZonesForDivision,
  submitDivision,
  updateDivision,
  validateDivisionForm,
  type DivisionRecord,
  type ParentLookup,
} from "@/app/ui-services/ui-api-linkservice/divisions";
import { invalidateDivisionQueries } from "@/app/ui-services/state/mdm-query-store";
import { canWriteMasters } from "@/app/ui-services/state/mdm-write-access";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "governance", label: "Governance" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<DivisionRecord, "id">;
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

function lookupLabel(item: ParentLookup) {
  return `${item.code}${item.name ? ` · ${item.name}` : ""}`;
}

export function DivisionFormPage({
  mode,
  recordId,
}: {
  mode: "create" | "view" | "edit";
  recordId?: string;
}) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const role = useAuthStore((state) => state.user?.role);
  const [tab, setTab] = useState<TabId>("identity");
  const [form, setForm] = useState<FormState>(EMPTY_DIVISION);
  const [zones, setZones] = useState<ParentLookup[]>([]);
  const [legalEntities, setLegalEntities] = useState<ParentLookup[]>([]);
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
    const record = await getDivision(token, id);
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
      setForm({ ...EMPTY_DIVISION });
      setLoading(false);
    }
    if (!hasHydrated || !accessToken) {
      if (mode !== "create") {
        setLoading(false);
        setError("Sign in is required to open this division.");
      }
      return;
    }
    let cancelled = false;
    void Promise.all([listPublishedZonesForDivision(accessToken), listPublishedLegalEntities(accessToken)])
      .then(async ([zoneRows, legalRows]) => {
        if (cancelled) return;
        setZones(zoneRows);
        setLegalEntities(legalRows);
        if (mode === "create") {
          setForm((current) => ({
            ...current,
            zoneId: current.zoneId || zoneRows[0]?.id || "",
            legalEntityId: current.legalEntityId || legalRows[0]?.id || "",
          }));
          return;
        }
        if (!recordId) return;
        setLoading(true);
        await loadRecord(recordId, accessToken);
      })
      .catch((loadError) => {
        if (cancelled) return;
        if (isForbiddenError(loadError)) setForbidden(true);
        setError(loadError instanceof Error ? loadError.message : "Unable to load this division.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated, mode, recordId]);

  function firstInvalidTab(next: Partial<Record<FieldKey, string>>): TabId {
    if (
      next.code ||
      next.name ||
      next.legalEntityId ||
      next.zoneId ||
      next.postalCode ||
      next.city ||
      next.country ||
      next.timeZone ||
      next.email ||
      next.telephone ||
      next.mobile ||
      next.fax
    ) {
      return "identity";
    }
    return "governance";
  }

  async function persist(token: string, values: FormState) {
    if (mode !== "create" && recordId) {
      await updateDivision(token, recordId, values);
      await loadRecord(recordId, token);
      setToast("Division saved as DRAFT.");
      return recordId;
    }
    const createdId = await createDivisionRecord(token, values);
    setToast("Division saved as DRAFT.");
    window.location.assign(
      createdId ? `/masters/divisions/${encodeURIComponent(createdId)}` : "/masters/divisions",
    );
    return createdId;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy || !canWrite) return;
    if (!accessToken) {
      setError("Sign in is required to save this division.");
      return;
    }
    const nextErrors = validateDivisionForm(form);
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
      country: form.country.trim().toUpperCase(),
      language: form.language.trim().toUpperCase(),
    };
    setError(null);
    setToast(null);
    setBusy(true);
    try {
      await persist(accessToken, values);
      invalidateDivisionQueries();
    } catch (saveError) {
      await handleMutationError(saveError, values);
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitForApproval() {
    if (readOnly || busy || !canWrite || !recordId || !accessToken) return;
    const nextErrors = validateDivisionForm(form);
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
      await updateDivision(accessToken, recordId, {
        ...form,
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
      });
      await submitDivision(accessToken, recordId, form.reason);
      invalidateDivisionQueries();
      setToast("Division submitted.");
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
      setError("You do not have permission to save this division.");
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
      setFieldErrors({ [field]: saveError.message });
      setTab(firstInvalidTab({ [field]: saveError.message }));
      setError(saveError.message);
    } else {
      setError(saveError instanceof Error ? saveError.message : "Unable to save this division.");
    }
  }

  const title = mode === "create" ? "Create division" : readOnly ? "View division" : "Edit division";
  const layoutMode = readOnly ? "view" : mode === "create" ? "create" : "edit";

  return (
    <DummyMasterFormLayout
      listHref="/masters/divisions"
      crumb="Division"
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
        <p className="text-sm text-[var(--chrome-muted)]">Loading division…</p>
      ) : tab === "identity" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Division Code" htmlFor="code" required error={fieldErrors.code}>
            <input
              id="code"
              className={fieldClass}
              value={form.code}
              disabled={readOnly}
              onBlur={() => setForm((current) => ({ ...current, code: current.code.trim().toUpperCase() }))}
              onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))}
            />
          </Field>
          <Field label="Division Name" htmlFor="name" required error={fieldErrors.name}>
            <input
              id="name"
              className={fieldClass}
              value={form.name}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            />
          </Field>
          <Field label="Legal Entity" htmlFor="legalEntityId" required error={fieldErrors.legalEntityId}>
            <select
              id="legalEntityId"
              className={fieldClass}
              value={form.legalEntityId}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, legalEntityId: event.target.value }))}
            >
              <option value="">Select published legal entity</option>
              {legalEntities.map((item) => (
                <option key={item.id} value={item.id}>
                  {lookupLabel(item)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Zone" htmlFor="zoneId" required error={fieldErrors.zoneId} note="Published Zones only.">
            <select
              id="zoneId"
              className={fieldClass}
              value={form.zoneId}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, zoneId: event.target.value }))}
            >
              <option value="">Select published zone</option>
              {zones.map((item) => (
                <option key={item.id} value={item.id}>
                  {lookupLabel(item)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Search Term 1" htmlFor="searchTerm1" error={fieldErrors.searchTerm1} note="SAP search term.">
            <input
              id="searchTerm1"
              className={fieldClass}
              value={form.searchTerm1}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, searchTerm1: event.target.value }))}
            />
          </Field>
          <Field label="Search Term 2" htmlFor="searchTerm2" error={fieldErrors.searchTerm2}>
            <input
              id="searchTerm2"
              className={fieldClass}
              value={form.searchTerm2}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, searchTerm2: event.target.value }))}
            />
          </Field>
          <Field label="Street / House Number" htmlFor="street" error={fieldErrors.street} wide>
            <input
              id="street"
              className={fieldClass}
              value={form.street}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, street: event.target.value }))}
            />
          </Field>
          <Field label="District" htmlFor="district" error={fieldErrors.district}>
            <input
              id="district"
              className={fieldClass}
              value={form.district}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, district: event.target.value }))}
            />
          </Field>
          <Field label="Postal Code" htmlFor="postalCode" required error={fieldErrors.postalCode}>
            <input
              id="postalCode"
              className={fieldClass}
              value={form.postalCode}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, postalCode: event.target.value }))}
            />
          </Field>
          <Field label="City" htmlFor="city" required error={fieldErrors.city}>
            <input
              id="city"
              className={fieldClass}
              value={form.city}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, city: event.target.value }))}
            />
          </Field>
          <Field label="Country / Region" htmlFor="country" required error={fieldErrors.country}>
            <select
              id="country"
              className={fieldClass}
              value={form.country}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, country: event.target.value }))}
            >
              {DIVISION_COUNTRIES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Region" htmlFor="region" error={fieldErrors.region} note="State / province.">
            <select
              id="region"
              className={fieldClass}
              value={form.region}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, region: event.target.value }))}
            >
              <option value="">Select region</option>
              {DIVISION_REGIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Time Zone" htmlFor="timeZone" required error={fieldErrors.timeZone} note="IANA operating clock.">
            <select
              id="timeZone"
              className={fieldClass}
              value={form.timeZone}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, timeZone: event.target.value }))}
            >
              {DIVISION_TIME_ZONES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          <Field label="PO Box" htmlFor="poBox" error={fieldErrors.poBox}>
            <input
              id="poBox"
              className={fieldClass}
              value={form.poBox}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, poBox: event.target.value }))}
            />
          </Field>
          <Field label="PO Box Postal Code" htmlFor="poBoxPostalCode" error={fieldErrors.poBoxPostalCode}>
            <input
              id="poBoxPostalCode"
              className={fieldClass}
              value={form.poBoxPostalCode}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, poBoxPostalCode: event.target.value }))}
            />
          </Field>
          <Field label="Company Postal Code" htmlFor="companyPostalCode" error={fieldErrors.companyPostalCode}>
            <input
              id="companyPostalCode"
              className={fieldClass}
              value={form.companyPostalCode}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, companyPostalCode: event.target.value }))}
            />
          </Field>
          <Field label="Language" htmlFor="language" error={fieldErrors.language}>
            <select
              id="language"
              className={fieldClass}
              value={form.language}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, language: event.target.value }))}
            >
              <option value="">Select language</option>
              {DIVISION_LANGUAGES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Telephone" htmlFor="telephone" error={fieldErrors.telephone}>
            <input
              id="telephone"
              type="tel"
              className={fieldClass}
              value={form.telephone}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, telephone: event.target.value }))}
            />
          </Field>
          <Field label="Extension" htmlFor="extension" error={fieldErrors.extension}>
            <input
              id="extension"
              className={fieldClass}
              value={form.extension}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, extension: event.target.value }))}
            />
          </Field>
          <Field label="Mobile Phone" htmlFor="mobile" error={fieldErrors.mobile}>
            <input
              id="mobile"
              type="tel"
              className={fieldClass}
              value={form.mobile}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, mobile: event.target.value }))}
            />
          </Field>
          <Field label="Fax" htmlFor="fax" error={fieldErrors.fax}>
            <input
              id="fax"
              type="tel"
              className={fieldClass}
              value={form.fax}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, fax: event.target.value }))}
            />
          </Field>
          <Field label="E-Mail" htmlFor="email" error={fieldErrors.email}>
            <input
              id="email"
              type="email"
              className={fieldClass}
              value={form.email}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
            />
          </Field>
          <Field label="Standard Method" error={fieldErrors.standardMethod} wide>
            <div className="grid gap-2 sm:grid-cols-2">
              {DIVISION_STANDARD_METHODS.map((option) => (
                <label key={option} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                  <input
                    type="radio"
                    name="standardMethod"
                    checked={form.standardMethod === option}
                    disabled={readOnly}
                    onChange={() => setForm((current) => ({ ...current, standardMethod: option }))}
                  />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </Field>
          <Field label="Comments" htmlFor="comments" error={fieldErrors.comments} wide>
            <textarea
              id="comments"
              className={`${fieldClass} min-h-[88px] resize-y`}
              value={form.comments}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, comments: event.target.value }))}
            />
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
              {DIVISION_REASONS.map((option) => (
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
              {DIVISION_STATUSES.map((option) => (
                <label key={option} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                  <input type="radio" name="status" checked={form.status === option} readOnly disabled />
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
