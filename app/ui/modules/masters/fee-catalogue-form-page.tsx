"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import {
  CHARGE_TYPES,
  CUSTOM_FEE_TYPE,
  createFee,
  EMPTY_FEE,
  FEE_CURRENCIES,
  FEE_REASONS,
  FEE_STATUSES,
  FEE_TYPES,
  getFee,
  isForbiddenError,
  isStaleVersionError,
  listPublishedFees,
  parseFeeRate,
  publishedFeeTypes,
  submitFee,
  updateFee,
  validateFeeForm,
  type FeeRecord,
} from "@/app/ui-services/ui-api-linkservice/fees";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";
import { canAddFeeType, canWriteMasters } from "@/app/ui-services/state/mdm-write-access";
import { invalidateFeeQueries } from "@/app/ui-services/state/mdm-query-store";

const TABS = [
  { id: "definition", label: "Definition" },
  { id: "governance", label: "Governance" },
  { id: "system", label: "System" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<FeeRecord, "id">;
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

export function FeeCatalogueFormPage({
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
  const [form, setForm] = useState<FormState>(EMPTY_FEE);
  const [customFeeType, setCustomFeeType] = useState("");
  const [usingCustomType, setUsingCustomType] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(mode !== "create");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [forbidden, setForbidden] = useState(false);
  const [publishedTypes, setPublishedTypes] = useState<string[]>([...FEE_TYPES]);
  const pendingLocked = form.status === "PENDING" || form.status === "ARCHIVED";
  const canWrite = canWriteMasters(role, accessToken) && !forbidden && !pendingLocked;
  const readOnly = mode === "view" || pendingLocked;
  const allowCustomType = canAddFeeType(role);
  const selectedFeeType = usingCustomType ? CUSTOM_FEE_TYPE : form.feeType;

  async function loadRecord(id: string, token: string) {
    const record = await getFee(token, id);
    const { id: _id, ...values } = record;
    void _id;
    setForm(values);
    const isCatalogType = FEE_TYPES.includes(values.feeType as (typeof FEE_TYPES)[number]);
    setUsingCustomType(!isCatalogType);
    setCustomFeeType(isCatalogType ? "" : values.feeType);
  }

  useEffect(() => {
    setTab("definition");
    setError(null);
    setToast(null);
    setFieldErrors({});
    setBusy(false);
    if (mode === "create") {
      setForm({ ...EMPTY_FEE });
      setCustomFeeType("");
      setUsingCustomType(false);
      setLoading(false);
      return;
    }
    if (!hasHydrated) return;
    if (!recordId || !accessToken) {
      setLoading(false);
      setError("Sign in is required to open this fee.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void loadRecord(recordId, accessToken)
      .catch((loadError) => {
        if (cancelled) return;
        if (isForbiddenError(loadError)) setForbidden(true);
        setError(loadError instanceof Error ? loadError.message : "Unable to load this fee.");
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
    let cancelled = false;
    void listPublishedFees(accessToken)
      .then((rows) => {
        if (!cancelled) setPublishedTypes(publishedFeeTypes(rows));
      })
      .catch(() => {
        if (!cancelled) setPublishedTypes([...FEE_TYPES]);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated]);

  function firstInvalidTab(next: Partial<Record<FieldKey, string>>): TabId {
    if (next.code || next.name || next.feeType || next.chargeType || next.rate || next.currency) return "definition";
    if (next.validFrom || next.validTo || next.reason || next.changeNote) return "governance";
    return "system";
  }

  function validate(): Partial<Record<FieldKey, string>> {
    return validateFeeForm(
      {
        ...form,
        feeType: selectedFeeType === CUSTOM_FEE_TYPE ? CUSTOM_FEE_TYPE : form.feeType,
      },
      customFeeType,
    );
  }

  async function persist(token: string, values: FormState) {
    if (mode !== "create" && recordId) {
      await updateFee(token, recordId, values);
      await loadRecord(recordId, token);
      setToast("Fee saved as DRAFT.");
      return recordId;
    }
    const createdId = await createFee(token, values);
    setToast("Fee saved as DRAFT.");
    if (createdId) {
      window.location.assign(`/masters/fee-catalogue/${encodeURIComponent(createdId)}`);
    } else {
      window.location.assign("/masters/fee-catalogue");
    }
    return createdId;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy || !canWrite) return;
    if (!accessToken) {
      setError("Sign in is required to save this fee.");
      return;
    }
    const nextErrors = validate();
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
      feeType: selectedFeeType === CUSTOM_FEE_TYPE ? customFeeType.trim() : form.feeType.trim(),
      rate: String(parseFeeRate(form.rate)),
    };
    setError(null);
    setToast(null);
    setBusy(true);
    try {
      await persist(accessToken, values);
      invalidateFeeQueries();
    } catch (saveError) {
      await handleMutationError(saveError, values);
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitForApproval() {
    if (readOnly || busy || !canWrite || !recordId || !accessToken) return;
    const nextErrors = validate();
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
      await updateFee(accessToken, recordId, {
        ...form,
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        feeType: selectedFeeType === CUSTOM_FEE_TYPE ? customFeeType.trim() : form.feeType.trim(),
        rate: String(parseFeeRate(form.rate)),
      });
      await submitFee(accessToken, recordId, form.reason);
      invalidateFeeQueries();
      setToast("Fee submitted.");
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
      setError("You do not have permission to save this fee.");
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
      setError(saveError instanceof Error ? saveError.message : "Unable to save this fee.");
    }
  }

  const title = mode === "create" ? "Create fee" : readOnly ? "View fee" : "Edit fee";
  const layoutMode = readOnly ? "view" : mode === "create" ? "create" : "edit";

  return (
    <DummyMasterFormLayout
      listHref="/masters/fee-catalogue"
      crumb="Fee Catalogue"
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
        <p className="text-sm text-[var(--chrome-muted)]">Loading fee…</p>
      ) : tab === "definition" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Fee Code" htmlFor="code" required error={fieldErrors.code}>
            <input
              id="code"
              name="code"
              className={fieldClass}
              placeholder="FEE-HALT"
              value={form.code}
              disabled={readOnly}
              onBlur={() => setForm((current) => ({ ...current, code: current.code.trim().toUpperCase() }))}
              onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))}
            />
          </Field>
          <Field label="Fee Name" htmlFor="name" required error={fieldErrors.name}>
            <input
              id="name"
              name="name"
              className={fieldClass}
              placeholder="Halting Charges"
              value={form.name}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            />
          </Field>
          <Field label="Fee Type" htmlFor="feeType" required error={fieldErrors.feeType} wide>
            <select
              id="feeType"
              name="feeType"
              className={fieldClass}
              value={selectedFeeType === CUSTOM_FEE_TYPE ? CUSTOM_FEE_TYPE : form.feeType}
              disabled={readOnly}
              onChange={(event) => {
                const value = event.target.value;
                if (value === CUSTOM_FEE_TYPE) {
                  setUsingCustomType(true);
                  setForm((current) => ({ ...current, feeType: customFeeType }));
                  return;
                }
                setUsingCustomType(false);
                setForm((current) => ({ ...current, feeType: value }));
              }}
            >
              {publishedTypes.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
              {allowCustomType ? <option value={CUSTOM_FEE_TYPE}>Add new type…</option> : null}
            </select>
            {allowCustomType && usingCustomType ? (
              <input
                className={`${fieldClass} mt-2`}
                placeholder="New fee type"
                value={customFeeType}
                disabled={readOnly}
                onChange={(event) => {
                  setCustomFeeType(event.target.value);
                  setForm((current) => ({ ...current, feeType: event.target.value }));
                }}
              />
            ) : null}
          </Field>
          <Field label="Charge Type" required error={fieldErrors.chargeType} wide>
            <div className="grid gap-2 sm:grid-cols-2">
              {CHARGE_TYPES.map((option) => (
                <label key={option} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                  <input
                    type="radio"
                    name="chargeType"
                    value={option}
                    checked={form.chargeType === option}
                    disabled={readOnly}
                    onChange={() => setForm((current) => ({ ...current, chargeType: option }))}
                  />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </Field>
          <Field label="Rate" htmlFor="rate" required error={fieldErrors.rate}>
            <input
              id="rate"
              name="rate"
              className={fieldClass}
              inputMode="decimal"
              placeholder="0.00"
              value={form.rate}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, rate: event.target.value }))}
            />
          </Field>
          <Field label="Currency" htmlFor="currency" error={fieldErrors.currency}>
            <select
              id="currency"
              name="currency"
              className={fieldClass}
              value={form.currency || "INR"}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, currency: event.target.value }))}
            >
              {FEE_CURRENCIES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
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
              {FEE_REASONS.map((option) => (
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
              {FEE_STATUSES.map((option) => (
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
