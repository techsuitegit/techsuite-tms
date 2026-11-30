import {
  changeReason,
  dateValue,
  listItems,
  MdmClientError,
  oneItem,
  pickEnum,
  readCreatedId,
  requestMdm,
  textValue,
} from "@/app/ui-services/api/mdm-http";

const API = "http://localhost:3001";
const URL = `${API}/api/v1/mdm/ptl-thresholds`;

export const PTL_VEHICLE_CLASSES = [
  "BOBTAIL_LPG",
  "BOBTAIL_REFINED",
  "TRANSPORT_TRACTOR",
  "TANK_TRAILER",
  "CYLINDER_TRUCK",
] as const;

/** UI options only — ALLOW_SILENT is never offered (SOW). */
export const PTL_BELOW_ACTIONS = ["WARN_REASON", "BLOCK_UNLESS_URGENT", "BLOCK"] as const;

export const PTL_BELOW_ACTION_LABELS: Record<(typeof PTL_BELOW_ACTIONS)[number], string> = {
  WARN_REASON: "Warn and require reason",
  BLOCK_UNLESS_URGENT: "Block unless urgent",
  BLOCK: "Block — no exception",
};

export const PTL_OVERRIDE_ROLES = ["PLANNER", "KEY_USER", "OPS_MANAGER"] as const;
export const PTL_REASONS = ["Correction", "New record", "Regulatory update", "Commercial change"] as const;
export const PTL_STATUSES = ["DRAFT", "PENDING", "PUBLISHED", "REJECTED", "ARCHIVED"] as const;

export type PtlThresholdRecord = {
  id: string;
  code: string;
  vehicleClass: string;
  minLoadPct: string;
  belowAction: string;
  urgentExempt: boolean;
  overrideRole: string;
  validFrom: string;
  validTo: string;
  reason: string;
  changeNote: string;
  status: string;
  versionNo: string;
  externalId: string;
  updatedAt: string;
};

export const EMPTY_PTL_THRESHOLD: Omit<PtlThresholdRecord, "id"> = {
  code: "",
  vehicleClass: "BOBTAIL_LPG",
  minLoadPct: "",
  belowAction: "WARN_REASON",
  urgentExempt: false,
  overrideRole: "PLANNER",
  validFrom: new Date().toISOString().slice(0, 10),
  validTo: "",
  reason: "New record",
  changeNote: "",
  status: "DRAFT",
  versionNo: "1",
  externalId: "",
  updatedAt: "",
};

export function parseMinLoadPct(value: string) {
  const parsed = Number(value.trim());
  if (!value.trim() || !Number.isFinite(parsed) || parsed < 1 || parsed > 100) return null;
  return parsed;
}

export type PtlFieldErrors = Partial<Record<keyof Omit<PtlThresholdRecord, "id">, string>>;

export function validatePtlThresholdForm(values: Omit<PtlThresholdRecord, "id">): PtlFieldErrors {
  const errors: PtlFieldErrors = {};
  if (!values.code.trim()) errors.code = "Rule Code is required.";
  if (!PTL_VEHICLE_CLASSES.includes(values.vehicleClass as (typeof PTL_VEHICLE_CLASSES)[number])) {
    errors.vehicleClass = "Vehicle Type is required.";
  }
  if (parseMinLoadPct(values.minLoadPct) == null) {
    errors.minLoadPct = "Minimum Load % must be a number from 1 to 100.";
  }
  if (!PTL_BELOW_ACTIONS.includes(values.belowAction as (typeof PTL_BELOW_ACTIONS)[number])) {
    errors.belowAction = "Below threshold action is required.";
  }
  if (values.belowAction === "ALLOW_SILENT") {
    errors.belowAction = "Allow silently is not offered.";
  }
  if (!PTL_OVERRIDE_ROLES.includes(values.overrideRole as (typeof PTL_OVERRIDE_ROLES)[number])) {
    errors.overrideRole = "Override authority is required.";
  }
  if (!values.validFrom.trim()) errors.validFrom = "Valid From is required.";
  if (values.validFrom && values.validTo && values.validTo < values.validFrom) {
    errors.validTo = "Valid To must be on or after Valid From.";
  }
  if (!values.reason.trim()) errors.reason = "Reason for Change is required.";
  if (!values.status.trim()) errors.status = "Status is required.";
  if (!values.versionNo.trim()) errors.versionNo = "Version No. is required.";
  return errors;
}

export function mapPtlThreshold(item: Record<string, unknown>): PtlThresholdRecord {
  const belowAction = textValue(item.belowAction);
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    vehicleClass: pickEnum(textValue(item.vehicleClass), PTL_VEHICLE_CLASSES, {}, "BOBTAIL_LPG"),
    minLoadPct: item.minLoadPct == null ? "" : textValue(item.minLoadPct),
    belowAction: PTL_BELOW_ACTIONS.includes(belowAction as (typeof PTL_BELOW_ACTIONS)[number])
      ? belowAction
      : "WARN_REASON",
    urgentExempt: item.urgentExempt === true || textValue(item.urgentExempt) === "Yes",
    overrideRole: pickEnum(textValue(item.overrideRole), PTL_OVERRIDE_ROLES, {}, "PLANNER"),
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason) || "New record",
    changeNote: textValue(item.changeNote),
    status: textValue(item.status) || "DRAFT",
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
    updatedAt: dateValue(item.updatedAt),
  };
}

function toBody(values: Omit<PtlThresholdRecord, "id">, versionNo?: number) {
  const minLoadPct = parseMinLoadPct(values.minLoadPct) ?? 1;
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    vehicleClass: pickEnum(values.vehicleClass, PTL_VEHICLE_CLASSES, {}, "BOBTAIL_LPG"),
    minLoadPct,
    belowAction: pickEnum(values.belowAction, PTL_BELOW_ACTIONS, {}, "WARN_REASON"),
    urgentExempt: values.urgentExempt,
    overrideRole: pickEnum(values.overrideRole, PTL_OVERRIDE_ROLES, {}, "PLANNER"),
    validFrom: values.validFrom.trim(),
    validTo: values.validTo.trim() || null,
    reason: changeReason(values.reason),
    changeNote: values.changeNote.trim() || null,
    externalId: values.externalId.trim() || null,
  };
  if (versionNo) body.versionNo = versionNo;
  return body;
}

export async function listPtlThresholds(token: string): Promise<PtlThresholdRecord[]> {
  const parsed = await requestMdm(
    token,
    `${URL}?page=1&pageSize=100&sort=code`,
    { method: "GET" },
    "Unable to load PTL thresholds.",
    "Unable to reach the PTL threshold service.",
  );
  return listItems(parsed).map(mapPtlThreshold).filter((item) => item.id);
}

export async function getPtlThreshold(token: string, id: string): Promise<PtlThresholdRecord> {
  const parsed = await requestMdm(
    token,
    `${URL}/${encodeURIComponent(id)}`,
    { method: "GET" },
    "Unable to load this PTL threshold.",
    "Unable to reach the PTL threshold service.",
  );
  const item = oneItem(parsed);
  if (!item) throw new Error("PTL threshold was not found.");
  const record = mapPtlThreshold(item);
  if (!record.id) throw new Error("PTL threshold was not found.");
  return record;
}

export async function createPtlThreshold(token: string, values: Omit<PtlThresholdRecord, "id">) {
  const parsed = await requestMdm(
    token,
    URL,
    { method: "POST", body: JSON.stringify(toBody(values)) },
    "Unable to create the PTL threshold.",
    "Unable to reach the PTL threshold service.",
  );
  return readCreatedId(parsed);
}

export async function updatePtlThreshold(token: string, id: string, values: Omit<PtlThresholdRecord, "id">) {
  const versionNo = Number(values.versionNo);
  await requestMdm(
    token,
    `${URL}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(toBody(values, Number.isInteger(versionNo) && versionNo > 0 ? versionNo : 1)),
    },
    "Unable to update the PTL threshold.",
    "Unable to reach the PTL threshold service.",
  );
}

export async function submitPtlThreshold(token: string, id: string, reason: string) {
  await requestMdm(
    token,
    `${URL}/${encodeURIComponent(id)}/submit`,
    { method: "POST", body: JSON.stringify({ reason }) },
    "Unable to submit the PTL threshold.",
    "Unable to reach the PTL threshold service.",
  );
}

export function isForbiddenError(error: unknown) {
  return error instanceof MdmClientError && error.status === 403;
}

export function isStaleVersionError(error: unknown) {
  return (
    error instanceof MdmClientError &&
    (error.code === "STALE_VERSION" || /record changed by another user/i.test(error.message))
  );
}
