"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

import { useAuthStore } from "@/app/store/auth-store";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import {
  DG_CLASSES,
  DG_GEOM_SOURCES,
  DG_REASONS,
  DG_SOURCE_KINDS,
  DG_STATUSES,
  EMPTY_DG_RESTRICTION,
  TUNNEL_CATEGORIES,
  computeGeometryMetrics,
  createDgRestrictionZone,
  findKind,
  formatClassesLabel,
  getDgRestrictionZone,
  isForbiddenError,
  isPublishableSource,
  isStaleVersionError,
  listDgRestrictionKinds,
  minutesToTime,
  paramLabel,
  publishBlockReasonFor,
  submitDgRestrictionZone,
  timeToMinutes,
  updateDgRestrictionZone,
  validateDgRestrictionForm,
  type DgRestrictionKind,
  type DgRestrictionRecord,
} from "@/app/ui-services/ui-api-linkservice/dg-restriction-zones";
import { invalidateDgRestrictionQueries } from "@/app/ui-services/state/mdm-query-store";
import { canWriteMasters } from "@/app/ui-services/state/mdm-write-access";
import { DgGeometryPreview } from "@/app/ui/modules/masters/dg-geometry-preview";
import { DummyMasterFormLayout } from "@/app/ui/modules/masters/dummy-master-form-layout";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "geometry", label: "Geometry" },
  { id: "restriction", label: "Restriction" },
  { id: "source", label: "Source & Review" },
  { id: "governance", label: "Governance" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type FormState = Omit<DgRestrictionRecord, "id">;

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

export function DgRestrictionZoneFormPage({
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
  const [form, setForm] = useState<FormState>(EMPTY_DG_RESTRICTION);
  const [kinds, setKinds] = useState<DgRestrictionKind[]>([]);
  const [paramsClearedNote, setParamsClearedNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(mode !== "create");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [forbidden, setForbidden] = useState(false);
  const pendingLocked = form.status === "PENDING" || form.status === "ARCHIVED";
  const canWrite = canWriteMasters(role, accessToken) && !forbidden && !pendingLocked;
  const readOnly = mode === "view" || pendingLocked;
  const codeLocked = Boolean(recordId);
  const selectedKind = findKind(kinds, form.kindCode);
  const publishable = isPublishableSource(form.sourceKind);
  const publishBlockReason = publishBlockReasonFor(form.sourceKind);
  const allDay = form.windowFromMin === 0 && form.windowToMin === 1440;
  const wrapsMidnight = form.windowFromMin > form.windowToMin;
  const metrics = useMemo(() => computeGeometryMetrics(form.geometryText), [form.geometryText]);

  async function loadRecord(id: string, token: string) {
    const record = await getDgRestrictionZone(token, id);
    const { id: _id, ...values } = record;
    void _id;
    setForm(values);
  }

  useEffect(() => {
    setTab("identity");
    setError(null);
    setToast(null);
    setFieldErrors({});
    setParamsClearedNote(null);
    setBusy(false);
    if (mode === "create") {
      setForm({ ...EMPTY_DG_RESTRICTION });
      setLoading(false);
    }
    if (!hasHydrated || !accessToken) {
      if (mode !== "create") {
        setLoading(false);
        setError("Sign in is required to open this DG restriction zone.");
      }
      return;
    }
    let cancelled = false;
    void listDgRestrictionKinds(accessToken)
      .then(async (catalogue) => {
        if (cancelled) return;
        setKinds(catalogue);
        if (mode === "create" || !recordId) return;
        setLoading(true);
        await loadRecord(recordId, accessToken);
      })
      .catch((loadError) => {
        if (cancelled) return;
        if (isForbiddenError(loadError)) setForbidden(true);
        setError(loadError instanceof Error ? loadError.message : "Unable to load this DG restriction zone.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, hasHydrated, mode, recordId]);

  function firstInvalidTab(errors: Record<string, string>): TabId {
    if (errors.code || errors.name || errors.kindCode) return "identity";
    if (errors.geometry || errors.geomSource) return "geometry";
    if (
      errors.windowFromMin ||
      errors.windowToMin ||
      Object.keys(errors).some((key) => key.startsWith("params."))
    ) {
      return "restriction";
    }
    if (
      errors.sourceKind ||
      errors.sourceRef ||
      errors.sourceAuthority ||
      errors.sourceDated ||
      errors.reviewDue ||
      errors.notes
    ) {
      return "source";
    }
    return "governance";
  }

  function onKindChange(kindCode: string) {
    if (readOnly) return;
    setForm((current) => ({
      ...current,
      kindCode,
      params: {},
      comparatorStatus: findKind(kinds, kindCode)?.comparatorStatus ?? "",
    }));
    setParamsClearedNote("Parameters were cleared because Kind changed.");
  }

  function setParam(key: string, value: string) {
    if (readOnly) return;
    setForm((current) => ({ ...current, params: { ...current.params, [key]: value } }));
  }

  function toggleClass(dgClass: string) {
    if (readOnly) return;
    setForm((current) => ({
      ...current,
      dgClasses: current.dgClasses.includes(dgClass)
        ? current.dgClasses.filter((item) => item !== dgClass)
        : [...current.dgClasses, dgClass],
    }));
  }

  function onWindowTimeChange(field: "windowFromMin" | "windowToMin", value: string) {
    if (readOnly) return;
    const minutes = timeToMinutes(value);
    if (minutes == null) return;
    setForm((current) => ({ ...current, [field]: minutes }));
  }

  function onGeometryFile(file: File | null) {
    if (!file || readOnly) return;
    void file.text().then((text) => {
      setForm((current) => ({ ...current, geometryText: text }));
    });
  }

  async function persist(token: string, values: FormState) {
    if (mode !== "create" && recordId) {
      await updateDgRestrictionZone(token, recordId, values, kinds);
      await loadRecord(recordId, token);
      setToast("DG Restriction Zone saved as DRAFT.");
      return recordId;
    }
    const createdId = await createDgRestrictionZone(token, values, kinds);
    setToast("DG Restriction Zone saved as DRAFT.");
    window.location.assign(
      createdId
        ? `/masters/dg-restriction-zones/${encodeURIComponent(createdId)}`
        : "/masters/dg-restriction-zones",
    );
    return createdId;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy || !canWrite) return;
    if (!accessToken) {
      setError("Sign in is required to save this DG restriction zone.");
      return;
    }
    const nextErrors = validateDgRestrictionForm(form, kinds);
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
      publishable,
      publishBlockReason,
    };
    setError(null);
    setToast(null);
    setBusy(true);
    try {
      await persist(accessToken, values);
      invalidateDgRestrictionQueries();
    } catch (saveError) {
      await handleMutationError(saveError);
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitForApproval() {
    if (readOnly || busy || !canWrite || !recordId || !accessToken || !publishable) return;
    const nextErrors = validateDgRestrictionForm(form, kinds);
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
      await updateDgRestrictionZone(accessToken, recordId, form, kinds);
      await submitDgRestrictionZone(accessToken, recordId, form.reason);
      invalidateDgRestrictionQueries();
      setToast("DG Restriction Zone submitted.");
      await loadRecord(recordId, accessToken);
    } catch (saveError) {
      await handleMutationError(saveError);
    } finally {
      setBusy(false);
    }
  }

  async function handleMutationError(saveError: unknown) {
    if (isForbiddenError(saveError)) {
      setForbidden(true);
      setError("You do not have permission to save this DG restriction zone.");
    } else if (isStaleVersionError(saveError) && recordId && accessToken) {
      setError("record changed by another user");
      try {
        await loadRecord(recordId, accessToken);
        setFieldErrors({});
      } catch {
        setError("record changed by another user");
      }
    } else if (saveError instanceof MdmClientError) {
      const field = saveError.field || (saveError.code === "GEOMETRY_INVALID" ? "geometry" : "");
      if (field) {
        setFieldErrors({ [field]: saveError.message });
        setTab(firstInvalidTab({ [field]: saveError.message }));
      }
      setError(saveError.message);
    } else {
      setError(saveError instanceof Error ? saveError.message : "Unable to save this DG restriction zone.");
    }
  }

  const title =
    mode === "create" ? "Create DG Restriction Zone" : readOnly ? "View DG Restriction Zone" : "Edit DG Restriction Zone";
  const layoutMode = readOnly ? "view" : mode === "create" ? "create" : "edit";
  const areaDisplay = form.areaSqKm || metrics.areaSqKm;
  const vertexDisplay = form.vertexCount || metrics.vertexCount;

  return (
    <DummyMasterFormLayout
      listHref="/masters/dg-restriction-zones"
      crumb="DG Restriction Zone"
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
          <div className="mr-auto flex max-w-xl flex-col gap-1">
            <button
              type="button"
              className="app-btn-secondary self-start"
              disabled={busy || !publishable}
              title={!publishable ? publishBlockReason : undefined}
              onClick={() => void onSubmitForApproval()}
            >
              Submit
            </button>
            {!publishable ? <p className="text-xs text-red-700">{publishBlockReason}</p> : null}
          </div>
        ) : null
      }
    >
      {loading ? (
        <p className="text-sm text-[var(--chrome-muted)]">Loading DG Restriction Zone…</p>
      ) : tab === "identity" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Zone Code" htmlFor="code" required error={fieldErrors.code}>
            <input
              id="code"
              className={fieldClass}
              value={form.code}
              disabled={readOnly || codeLocked}
              onBlur={() => setForm((current) => ({ ...current, code: current.code.trim().toUpperCase() }))}
              onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))}
            />
          </Field>
          <Field
            label="Restriction"
            htmlFor="name"
            required
            error={fieldErrors.name}
            note="This is what a planner sees on a flag."
            wide
          >
            <input
              id="name"
              className={fieldClass}
              value={form.name}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            />
          </Field>
          <Field label="Kind" htmlFor="kindCode" required error={fieldErrors.kindCode} wide>
            <select
              id="kindCode"
              className={fieldClass}
              value={form.kindCode}
              disabled={readOnly}
              onChange={(event) => onKindChange(event.target.value)}
            >
              <option value="">Select kind</option>
              {kinds.map((kind) => (
                <option key={kind.code} value={kind.code}>
                  {kind.code} · {kind.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      ) : tab === "geometry" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Geometry (GeoJSON)" htmlFor="geometry" required error={fieldErrors.geometry} wide>
            <textarea
              id="geometry"
              className={`${fieldClass} min-h-[160px] font-mono text-xs`}
              value={form.geometryText}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, geometryText: event.target.value }))}
            />
            {readOnly ? null : (
              <input
                type="file"
                accept=".json,.geojson,application/geo+json,application/json"
                className="mt-2 block w-full text-xs text-[var(--chrome-muted)]"
                onChange={(event) => onGeometryFile(event.target.files?.[0] ?? null)}
              />
            )}
          </Field>
          <Field label="Map preview" wide>
            <DgGeometryPreview geometryText={form.geometryText} />
          </Field>
          <Field label="Geometry Source" htmlFor="geomSource" required error={fieldErrors.geomSource} wide>
            <select
              id="geomSource"
              className={fieldClass}
              value={form.geomSource}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, geomSource: event.target.value }))}
            >
              <option value="">Select geometry source</option>
              {DG_GEOM_SOURCES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Area" htmlFor="areaSqKm" note="Read-only, computed (km²).">
            <input id="areaSqKm" className={fieldClass} value={areaDisplay} disabled />
          </Field>
          <Field label="Vertices" htmlFor="vertexCount" note="Read-only, computed.">
            <input id="vertexCount" className={fieldClass} value={vertexDisplay} disabled />
          </Field>
        </div>
      ) : tab === "restriction" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {paramsClearedNote ? (
            <p className="sm:col-span-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {paramsClearedNote}
            </p>
          ) : null}
          <Field
            label="Classes"
            required
            error={fieldErrors.dgClasses}
            note={`Empty means ${formatClassesLabel([])}.`}
            wide
          >
            <div className="grid gap-2 sm:grid-cols-2">
              {DG_CLASSES.map((dgClass) => (
                <label key={dgClass} className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.dgClasses.includes(dgClass)}
                    disabled={readOnly}
                    onChange={() => toggleClass(dgClass)}
                  />
                  <span>{dgClass}</span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-[var(--chrome-muted)]">Selected: {formatClassesLabel(form.dgClasses)}</p>
          </Field>
          <Field label="Window From" htmlFor="windowFrom" required error={fieldErrors.windowFromMin}>
            <input
              id="windowFrom"
              type="time"
              className={fieldClass}
              value={minutesToTime(form.windowFromMin === 1440 ? 1439 : form.windowFromMin)}
              disabled={readOnly}
              onChange={(event) => onWindowTimeChange("windowFromMin", event.target.value)}
            />
          </Field>
          <Field
            label="Window To"
            htmlFor="windowTo"
            required
            error={fieldErrors.windowToMin}
            note={wrapsMidnight ? "From is later than To — window crosses midnight (+1 day)." : undefined}
          >
            <input
              id="windowTo"
              type="time"
              className={fieldClass}
              value={form.windowToMin === 1440 ? "23:59" : minutesToTime(form.windowToMin)}
              disabled={readOnly}
              onChange={(event) => onWindowTimeChange("windowToMin", event.target.value)}
            />
          </Field>
          <Field label="All day" wide>
            <label className="flex items-center gap-2 rounded-xl border border-[color:var(--enterprise-border)] px-3 py-2 text-sm">
              <input
                type="checkbox"
                checked={allDay}
                disabled={readOnly}
                onChange={(event) => {
                  if (event.target.checked) {
                    setForm((current) => ({ ...current, windowFromMin: 0, windowToMin: 1440 }));
                  }
                }}
              />
              <span>Set window to 00:00–24:00 (client convenience only)</span>
            </label>
          </Field>
          {(selectedKind?.requiredParams ?? []).map((key) => {
            const type = selectedKind?.paramTypes[key] ?? "string";
            const notChecked = selectedKind?.comparatorStatus === "NOT_IMPLEMENTED";
            return (
              <Field
                key={key}
                label={paramLabel(key)}
                htmlFor={`param-${key}`}
                required
                error={fieldErrors[`params.${key}`]}
                note={notChecked && key === "maxM" ? "Not checked by the planner (comparatorStatus = NOT_IMPLEMENTED)." : undefined}
                wide={type === "string"}
              >
                {key === "tunnelCategory" ? (
                  <select
                    id={`param-${key}`}
                    className={fieldClass}
                    value={form.params[key] ?? ""}
                    disabled={readOnly}
                    onChange={(event) => setParam(key, event.target.value)}
                  >
                    <option value="">Select tunnel category</option>
                    {TUNNEL_CATEGORIES.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={`param-${key}`}
                    className={fieldClass}
                    inputMode={type === "integer" || type === "number" ? "decimal" : "text"}
                    value={form.params[key] ?? ""}
                    disabled={readOnly}
                    onChange={(event) => setParam(key, event.target.value)}
                  />
                )}
              </Field>
            );
          })}
        </div>
      ) : tab === "source" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {form.sourceKind === "ILLUSTRATIVE" ? (
            <p className="sm:col-span-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              An illustrative source cannot be published. Submit researched restrictions via request form 07.
            </p>
          ) : null}
          <Field label="Source Kind" htmlFor="sourceKind" required error={fieldErrors.sourceKind} wide>
            <select
              id="sourceKind"
              className={fieldClass}
              value={form.sourceKind}
              disabled={readOnly}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  sourceKind: event.target.value,
                  publishable: isPublishableSource(event.target.value),
                  publishBlockReason: publishBlockReasonFor(event.target.value),
                }))
              }
            >
              <option value="">Select source kind</option>
              {DG_SOURCE_KINDS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Source Reference"
            htmlFor="sourceRef"
            required
            error={fieldErrors.sourceRef}
            note="The citation — rule and section, notification number, certificate number."
            wide
          >
            <input
              id="sourceRef"
              className={fieldClass}
              value={form.sourceRef}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, sourceRef: event.target.value }))}
            />
          </Field>
          {form.sourceKind === "ILLUSTRATIVE" ? null : (
            <>
              <Field label="Issuing Authority" htmlFor="sourceAuthority" required error={fieldErrors.sourceAuthority} wide>
                <input
                  id="sourceAuthority"
                  className={fieldClass}
                  value={form.sourceAuthority}
                  disabled={readOnly}
                  onChange={(event) => setForm((current) => ({ ...current, sourceAuthority: event.target.value }))}
                />
              </Field>
              <Field
                label="Source Dated"
                htmlFor="sourceDated"
                required
                error={fieldErrors.sourceDated}
                note="The document's own date, not the effective date."
              >
                <input
                  id="sourceDated"
                  type="date"
                  className={fieldClass}
                  value={form.sourceDated}
                  disabled={readOnly}
                  onChange={(event) => setForm((current) => ({ ...current, sourceDated: event.target.value }))}
                />
              </Field>
            </>
          )}
          <Field label="Source Link" htmlFor="sourceUrl" error={fieldErrors.sourceUrl} wide>
            <input
              id="sourceUrl"
              className={fieldClass}
              value={form.sourceUrl}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, sourceUrl: event.target.value }))}
            />
            {form.sourceUrl ? (
              <p className="mt-1 break-all text-xs text-[var(--chrome-muted)]" data-testid="source-url-plain">
                {form.sourceUrl}
              </p>
            ) : null}
          </Field>
          <Field label="Review Due" htmlFor="reviewDue" required error={fieldErrors.reviewDue}>
            <input
              id="reviewDue"
              type="date"
              className={fieldClass}
              value={form.reviewDue}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, reviewDue: event.target.value }))}
            />
          </Field>
          <Field label="Notes" htmlFor="notes" error={fieldErrors.notes} wide>
            <textarea
              id="notes"
              className={`${fieldClass} min-h-[88px] resize-y`}
              value={form.notes}
              disabled={readOnly}
              onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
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
              {DG_REASONS.map((option) => (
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
              {DG_STATUSES.map((option) => (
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
          <Field
            label="Comparator Status"
            htmlFor="comparatorStatus"
            required
            note={
              (form.comparatorStatus || selectedKind?.comparatorStatus) === "NOT_IMPLEMENTED"
                ? "Not checked by the planner"
                : undefined
            }
          >
            <input
              id="comparatorStatus"
              className={fieldClass}
              value={form.comparatorStatus || selectedKind?.comparatorStatus || ""}
              disabled
            />
          </Field>
          <Field label="Is Active" required error={fieldErrors.isActive} wide>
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
