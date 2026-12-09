"use client";

import { FormEvent, useEffect, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import {
  DEFAULT_ACCESS_SEQUENCE,
  EMPTY_CONDITION,
  EMPTY_PRICING_PROCEDURE,
  EMPTY_PRICING_RULE,
  PRICING_JOINS,
  PRICING_OPERATORS,
  PRICING_REASONS,
  PRICING_STATUSES,
  PRICING_VARIABLES,
  TRUCK_TYPES,
  createPricingProcedure,
  getPricingProcedure,
  isForbiddenError,
  isStaleVersionError,
  listPublishedMaterials,
  submitPricingProcedure,
  updatePricingProcedure,
  validatePricingProcedureForm,
  type MaterialLookup,
  type PricingProcedureRecord,
  type PricingRuleForm,
} from "@/app/ui-services/ui-api-linkservice/pricing-procedures";
import { invalidatePricingQueries } from "@/app/ui-services/state/mdm-query-store";
import { canWriteMasters } from "@/app/ui-services/state/mdm-write-access";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "rules", label: "Rules" },
  { id: "governance", label: "Governance" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<PricingProcedureRecord, "id">;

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

export function PricingProcedureFormPage({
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
  const [form, setForm] = useState<FormState>(EMPTY_PRICING_PROCEDURE);
  const [materials, setMaterials] = useState<MaterialLookup[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(mode !== "create");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [forbidden, setForbidden] = useState(false);
  const pendingLocked = form.status === "PENDING" || form.status === "ARCHIVED";
  const canWrite = canWriteMasters(role, accessToken) && !forbidden && !pendingLocked;
  const readOnly = mode === "view" || pendingLocked;

  async function loadRecord(id: string, token: string) {
    const record = await getPricingProcedure(token, id);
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
      setForm({
        ...EMPTY_PRICING_PROCEDURE,
        accessSequence: DEFAULT_ACCESS_SEQUENCE,
        rules: [{ ...EMPTY_PRICING_RULE, conditions: [{ ...EMPTY_CONDITION }] }],
      });
      setLoading(false);
    }
    if (!hasHydrated || !accessToken) {
      if (mode !== "create") {
        setLoading(false);
        setError("Sign in is required to open this pricing procedure.");
      }
      return;
    }
    let cancelled = false;
    void listPublishedMaterials(accessToken)
      .then(async (lookups) => {
        if (cancelled) return;
        setMaterials(lookups);
        if (mode === "create" || !recordId) return;
        setLoading(true);
        await loadRecord(recordId, accessToken);
      })
      .catch((loadError) => {
        if (cancelled) return;
        if (isForbiddenError(loadError)) setForbidden(true);
        setError(loadError instanceof Error ? loadError.message : "Unable to load this pricing procedure.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated, mode, recordId]);

  function firstInvalidTab(errors: Record<string, string>): TabId {
    if (errors.code || errors.name || errors.accessSequence || errors.active) return "identity";
    if (Object.keys(errors).some((key) => key === "rules" || key.startsWith("rules."))) return "rules";
    return "governance";
  }

  function setRule(index: number, next: PricingRuleForm) {
    if (readOnly) return;
    setForm((current) => ({
      ...current,
      rules: current.rules.map((rule, ruleIndex) => (ruleIndex === index ? next : rule)),
    }));
  }

  async function persist(token: string, values: FormState) {
    if (mode !== "create" && recordId) {
      await updatePricingProcedure(token, recordId, values);
      await loadRecord(recordId, token);
      setToast("Pricing procedure saved as DRAFT.");
      return recordId;
    }
    const createdId = await createPricingProcedure(token, values);
    setToast("Pricing procedure saved as DRAFT.");
    window.location.assign(
      createdId ? `/masters/pricing-procedures/${encodeURIComponent(createdId)}` : "/masters/pricing-procedures",
    );
    return createdId;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy || !canWrite) return;
    if (!accessToken) {
      setError("Sign in is required to save this pricing procedure.");
      return;
    }
    const nextErrors = validatePricingProcedureForm(form);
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
      accessSequence: form.accessSequence.trim(),
    };
    setError(null);
    setToast(null);
    setBusy(true);
    try {
      await persist(accessToken, values);
      invalidatePricingQueries();
    } catch (saveError) {
      await handleMutationError(saveError, values);
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitForApproval() {
    if (readOnly || busy || !canWrite || !recordId || !accessToken) return;
    const nextErrors = validatePricingProcedureForm(form);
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
      await updatePricingProcedure(accessToken, recordId, {
        ...form,
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
      });
      await submitPricingProcedure(accessToken, recordId, form.reason);
      invalidatePricingQueries();
      setToast("Pricing procedure submitted.");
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
      setError("You do not have permission to save this pricing procedure.");
    } else if (isStaleVersionError(saveError) && recordId && accessToken) {
      setError("record changed by another user");
      try {
        await loadRecord(recordId, accessToken);
        setFieldErrors({});
      } catch {
        setError("record changed by another user");
      }
    } else if (saveError instanceof MdmClientError && saveError.field) {
      const field = saveError.field;
      setFieldErrors({ [field]: saveError.message });
      setTab(firstInvalidTab({ [field]: saveError.message }));
      setError(saveError.message);
      void values;
    } else {
      setError(saveError instanceof Error ? saveError.message : "Unable to save this pricing procedure.");
    }
  }

  const title = mode === "create" ? "New procedure" : readOnly ? "View pricing procedure" : "Edit pricing procedure";
  const layoutMode = readOnly ? "view" : mode === "create" ? "create" : "edit";

  return (
    <DummyMasterFormLayout
      listHref="/masters/pricing-procedures"
      crumb="Pricing Procedure"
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
        <p className="text-sm text-[var(--chrome-muted)]">Loading pricing procedure…</p>
      ) : tab === "identity" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Procedure Code" htmlFor="code" required error={fieldErrors.code}>
            <input
              id="code"
              className={fieldClass}
              placeholder="PP-ROAD-01"
              value={form.code}
              disabled={readOnly}
              onBlur={() => setForm((current) => ({ ...current, code: current.code.trim().toUpperCase() }))}
              onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))}
            />
          </Field>
          <Field label="Procedure Name" htmlFor="name" required error={fieldErrors.name}>
            <input
              id="name"
              className={fieldClass}
              value={form.name}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            />
          </Field>
          <Field
            label="Access Sequence"
            htmlFor="accessSequence"
            required
            error={fieldErrors.accessSequence}
            note="Display of variable order. Default: Customer Class → Customer Name → Kilometres → Truck Type → Volume → Material."
            wide
          >
            <input
              id="accessSequence"
              className={fieldClass}
              value={form.accessSequence}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, accessSequence: event.target.value }))}
            />
          </Field>
          <Field label="Active" required error={fieldErrors.active} wide>
            <div className="grid gap-2 sm:grid-cols-2">
              {[true, false].map((option) => (
                <label key={String(option)} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                  <input
                    type="radio"
                    name="active"
                    checked={form.active === option}
                    disabled={readOnly}
                    onChange={() => setForm((current) => ({ ...current, active: option }))}
                  />
                  <span>{option ? "Yes" : "No"}</span>
                </label>
              ))}
            </div>
          </Field>
        </div>
      ) : tab === "rules" ? (
        <div className="space-y-4">
          {fieldErrors.rules ? <p className="text-xs text-red-600">{fieldErrors.rules}</p> : null}
          {form.rules.map((rule, ruleIndex) => (
            <div key={`${rule.code}-${ruleIndex}`} className="rounded-2xl border border-[color:var(--enterprise-border)] p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[var(--sidebar-text)]">Rule {ruleIndex + 1}</p>
                {readOnly || form.rules.length === 1 ? null : (
                  <button
                    type="button"
                    className="app-btn-secondary py-1 text-xs"
                    onClick={() => setForm((current) => ({ ...current, rules: current.rules.filter((_, index) => index !== ruleIndex) }))}
                  >
                    Remove
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Rule code" required error={fieldErrors[`rules.${ruleIndex}.code`]}>
                  <input
                    className={fieldClass}
                    value={rule.code}
                    disabled={readOnly}
                    onBlur={() => setRule(ruleIndex, { ...rule, code: rule.code.trim().toUpperCase() })}
                    onChange={(event) => setRule(ruleIndex, { ...rule, code: event.target.value })}
                  />
                </Field>
                <Field label="Priority" required error={fieldErrors[`rules.${ruleIndex}.priority`]} note="Lower runs first (SAP access).">
                  <input
                    className={fieldClass}
                    inputMode="numeric"
                    value={rule.priority}
                    disabled={readOnly}
                    onChange={(event) => setRule(ruleIndex, { ...rule, priority: event.target.value })}
                  />
                </Field>
                <Field label="Join" required error={fieldErrors[`rules.${ruleIndex}.join`]} wide>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {PRICING_JOINS.map((join) => (
                      <label key={join} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                        <input
                          type="radio"
                          name={`join-${ruleIndex}`}
                          checked={rule.join === join}
                          disabled={readOnly}
                          onChange={() => setRule(ruleIndex, { ...rule, join })}
                        />
                        <span>{join}</span>
                      </label>
                    ))}
                  </div>
                </Field>
                <Field label="Result amount" required error={fieldErrors[`rules.${ruleIndex}.amount`]} note="Currency INR default.">
                  <input
                    className={fieldClass}
                    inputMode="decimal"
                    value={rule.amount}
                    disabled={readOnly}
                    onChange={(event) => setRule(ruleIndex, { ...rule, amount: event.target.value })}
                  />
                </Field>
              </div>
              <div className="mt-4 space-y-3">
                {rule.conditions.map((condition, conditionIndex) => {
                  const path = `rules.${ruleIndex}.conditions.${conditionIndex}`;
                  return (
                    <div key={`${condition.variable}-${conditionIndex}`} className="grid grid-cols-1 gap-3 rounded-xl border border-[color:var(--enterprise-border)] p-3 sm:grid-cols-2">
                      <Field label="Condition variable" required error={fieldErrors[`${path}.variable`]}>
                        <select
                          className={fieldClass}
                          value={condition.variable}
                          disabled={readOnly}
                          onChange={(event) => {
                            const variable = event.target.value;
                            const conditions = rule.conditions.map((item, index) =>
                              index === conditionIndex
                                ? {
                                    ...item,
                                    variable,
                                    value:
                                      variable === "TRUCK_TYPE"
                                        ? "BOBTAIL_LPG"
                                        : variable === "MATERIAL"
                                          ? ""
                                          : item.value,
                                  }
                                : item,
                            );
                            setRule(ruleIndex, { ...rule, conditions });
                          }}
                        >
                          {PRICING_VARIABLES.map((variable) => (
                            <option key={variable} value={variable}>
                              {variable}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Condition operator" required error={fieldErrors[`${path}.operator`]}>
                        <select
                          className={fieldClass}
                          value={condition.operator}
                          disabled={readOnly}
                          onChange={(event) => {
                            const operator = event.target.value;
                            const conditions = rule.conditions.map((item, index) =>
                              index === conditionIndex
                                ? { ...item, operator, value: operator === "NULL" ? "" : item.value }
                                : item,
                            );
                            setRule(ruleIndex, { ...rule, conditions });
                          }}
                        >
                          {PRICING_OPERATORS.map((operator) => (
                            <option key={operator} value={operator}>
                              {operator}
                            </option>
                          ))}
                        </select>
                      </Field>
                      {condition.operator === "NULL" ? null : (
                        <Field label="Condition value" required error={fieldErrors[`${path}.value`]} wide>
                          {condition.variable === "MATERIAL" ? (
                            <select
                              className={fieldClass}
                              value={condition.value}
                              disabled={readOnly}
                              onChange={(event) => {
                                const conditions = rule.conditions.map((item, index) =>
                                  index === conditionIndex ? { ...item, value: event.target.value } : item,
                                );
                                setRule(ruleIndex, { ...rule, conditions });
                              }}
                            >
                              <option value="">Select published material</option>
                              {materials.map((material) => (
                                <option key={material.id} value={material.id}>
                                  {material.code} · {material.name}
                                </option>
                              ))}
                            </select>
                          ) : condition.variable === "TRUCK_TYPE" ? (
                            <select
                              className={fieldClass}
                              value={condition.value}
                              disabled={readOnly}
                              onChange={(event) => {
                                const conditions = rule.conditions.map((item, index) =>
                                  index === conditionIndex ? { ...item, value: event.target.value } : item,
                                );
                                setRule(ruleIndex, { ...rule, conditions });
                              }}
                            >
                              {TRUCK_TYPES.map((truckType) => (
                                <option key={truckType} value={truckType}>
                                  {truckType}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              className={fieldClass}
                              value={condition.value}
                              disabled={readOnly}
                              onChange={(event) => {
                                const conditions = rule.conditions.map((item, index) =>
                                  index === conditionIndex ? { ...item, value: event.target.value } : item,
                                );
                                setRule(ruleIndex, { ...rule, conditions });
                              }}
                            />
                          )}
                        </Field>
                      )}
                      {readOnly || rule.conditions.length === 1 ? null : (
                        <div className="sm:col-span-2">
                          <button
                            type="button"
                            className="app-btn-secondary py-1.5 text-xs"
                            onClick={() =>
                              setRule(ruleIndex, {
                                ...rule,
                                conditions: rule.conditions.filter((_, index) => index !== conditionIndex),
                              })
                            }
                          >
                            Remove condition
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
                {readOnly ? null : (
                  <button
                    type="button"
                    className="app-btn-secondary py-1.5 text-xs"
                    onClick={() =>
                      setRule(ruleIndex, {
                        ...rule,
                        conditions: [...rule.conditions, { variable: "VOLUME", operator: "GT", value: "" }],
                      })
                    }
                  >
                    Add condition
                  </button>
                )}
              </div>
            </div>
          ))}
          {readOnly ? null : (
            <button
              type="button"
              className="app-btn-secondary"
              onClick={() =>
                setForm((current) => ({
                  ...current,
                  rules: [
                    ...current.rules,
                    {
                      ...EMPTY_PRICING_RULE,
                      code: `R${current.rules.length + 1}`,
                      priority: String((current.rules.length + 1) * 10),
                      amount: "",
                      conditions: [{ ...EMPTY_CONDITION }],
                    },
                  ],
                }))
              }
            >
              Add rule
            </button>
          )}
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
              {PRICING_REASONS.map((option) => (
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
              {PRICING_STATUSES.map((option) => (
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
