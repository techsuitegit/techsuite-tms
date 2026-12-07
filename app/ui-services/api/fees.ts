import {
  asRecord,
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

const FEES_URL = "http://localhost:3001/api/v1/mdm/fees";
const FEE_LOOKUPS_URL = "http://localhost:3001/api/v1/mdm/lookups/fees";

export const FEE_TYPES = [
  "Halting Charges",
  "Toll Fee",
  "Driver Batta Fee",
  "Waiting Charges",
  "Detention",
] as const;

export const CHARGE_TYPES = [
  "FLAT_PER_DELIVERY",
  "PER_VOLUME",
  "PER_STOP",
  "PER_HOUR",
  "PER_CYLINDER",
] as const;

export const FEE_CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED"] as const;
export const FEE_STATUSES = ["DRAFT", "PENDING", "PUBLISHED", "REJECTED", "ARCHIVED"] as const;
export const FEE_REASONS = ["Correction", "New record", "Regulatory update", "Commercial change"] as const;
export const CUSTOM_FEE_TYPE = "__custom__";

export type FeeRecord = {
  id: string;
  code: string;
  name: string;
  feeType: string;
  chargeType: string;
  rate: string;
  currency: string;
  validFrom: string;
  validTo: string;
  reason: string;
  changeNote: string;
  status: string;
  versionNo: string;
  externalId: string;
};

export const EMPTY_FEE: Omit<FeeRecord, "id"> = {
  code: "",
  name: "",
  feeType: "Halting Charges",
  chargeType: "FLAT_PER_DELIVERY",
  rate: "",
  currency: "INR",
  validFrom: new Date().toISOString().slice(0, 10),
  validTo: "",
  reason: "New record",
  changeNote: "",
  status: "DRAFT",
  versionNo: "1",
  externalId: "",
};

export function parseFeeRate(value: string) {
  const parsed = Number(value.trim());
  if (!value.trim() || !Number.isFinite(parsed) || parsed <= 0) return null;
  const rounded = Math.round(parsed * 100) / 100;
  if (Math.abs(rounded - parsed) > 1e-9) return null;
  if (rounded >= 1_000_000_000_000) return null;
  return rounded;
}

export function validateFeeForm(values: Omit<FeeRecord, "id">, customFeeType = "") {
  const errors: Partial<Record<keyof Omit<FeeRecord, "id">, string>> = {};
  const feeType =
    values.feeType === CUSTOM_FEE_TYPE ? customFeeType.trim() : values.feeType.trim();
  if (!values.code.trim()) errors.code = "Fee Code is required.";
  if (!values.name.trim()) errors.name = "Fee Name is required.";
  if (!feeType) errors.feeType = "Fee Type is required.";
  if (!values.chargeType.trim()) errors.chargeType = "Charge Type is required.";
  if (parseFeeRate(values.rate) == null) {
    errors.rate = "Rate must be greater than 0 with at most 2 decimal places.";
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

export function publishedFeeTypes(rows: FeeRecord[]) {
  const types = new Set<string>(FEE_TYPES);
  for (const row of rows) {
    const value = row.feeType.trim();
    if (value) types.add(value);
  }
  return [...types];
}

export function mapFee(item: Record<string, unknown>): FeeRecord {
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    feeType: textValue(item.feeType),
    chargeType: textValue(item.chargeType) || "FLAT_PER_DELIVERY",
    rate: item.rate == null ? "" : String(item.rate),
    currency: textValue(item.currency) || "INR",
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason) || "New record",
    changeNote: textValue(item.changeNote),
    status: textValue(item.status) || "DRAFT",
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
  };
}

function toBody(values: Omit<FeeRecord, "id">, versionNo?: number) {
  const rate = Number(values.rate);
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    feeType: values.feeType.trim(),
    chargeType: pickEnum(values.chargeType, CHARGE_TYPES, {}, "FLAT_PER_DELIVERY"),
    rate,
    currency: values.currency.trim() || "INR",
    validFrom: values.validFrom.trim(),
    validTo: values.validTo.trim() || null,
    reason: changeReason(values.reason),
    changeNote: values.changeNote.trim() || null,
    externalId: values.externalId.trim() || null,
  };
  if (versionNo) body.versionNo = versionNo;
  return body;
}

export async function listFees(token: string): Promise<FeeRecord[]> {
  const parsed = await requestMdm(
    token,
    `${FEES_URL}?page=1&pageSize=100&sort=code`,
    { method: "GET" },
    "Unable to load fee catalogue.",
    "Unable to reach the fee catalogue service.",
  );
  return listItems(parsed).map(mapFee).filter((item) => item.id);
}

export async function listPublishedFees(token: string): Promise<FeeRecord[]> {
  const parsed = await requestMdm(
    token,
    FEE_LOOKUPS_URL,
    { method: "GET" },
    "Unable to load published fees.",
    "Unable to reach the fee catalogue service.",
  );
  const items = Array.isArray(parsed) ? parsed : listItems(parsed);
  return items
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map(mapFee)
    .filter((item) => item.id);
}

export async function getFee(token: string, id: string): Promise<FeeRecord> {
  const parsed = await requestMdm(
    token,
    `${FEES_URL}/${encodeURIComponent(id)}`,
    { method: "GET" },
    "Unable to load this fee.",
    "Unable to reach the fee catalogue service.",
  );
  const item = oneItem(parsed);
  if (!item) throw new Error("Fee was not found.");
  const record = mapFee(item);
  if (!record.id) throw new Error("Fee was not found.");
  return record;
}

export async function createFee(token: string, values: Omit<FeeRecord, "id">) {
  const parsed = await requestMdm(
    token,
    FEES_URL,
    { method: "POST", body: JSON.stringify(toBody(values)) },
    "Unable to create the fee.",
    "Unable to reach the fee catalogue service.",
  );
  return readCreatedId(parsed);
}

export async function updateFee(token: string, id: string, values: Omit<FeeRecord, "id">) {
  const versionNo = Number(values.versionNo);
  await requestMdm(
    token,
    `${FEES_URL}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(toBody(values, Number.isInteger(versionNo) && versionNo > 0 ? versionNo : 1)),
    },
    "Unable to update the fee.",
    "Unable to reach the fee catalogue service.",
  );
}

export async function submitFee(token: string, id: string, reason: string) {
  await requestMdm(
    token,
    `${FEES_URL}/${encodeURIComponent(id)}/submit`,
    { method: "POST", body: JSON.stringify({ reason }) },
    "Unable to submit the fee.",
    "Unable to reach the fee catalogue service.",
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
