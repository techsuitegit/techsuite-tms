import {
  asRecord,
  changeReason,
  dateValue,
  listItems,
  MdmClientError,
  oneItem,
  readCreatedId,
  requestMdm,
  textValue,
} from "@/app/ui-services/api/mdm-http";

const API = "http://localhost:3001";
const DRIVERS_URL = `${API}/api/v1/mdm/drivers`;
const SHIPPING_POINT_LOOKUPS_URL = `${API}/api/v1/mdm/lookups/shipping-points`;
const CODE_RE = /^[A-Z0-9][A-Z0-9._\-/]{0,39}$/;

export const DRIVER_STATUSES = ["DRAFT", "PENDING", "PUBLISHED", "REJECTED", "ARCHIVED"] as const;
export const DRIVER_REASONS = ["Correction", "New record", "Regulatory update", "Commercial change"] as const;
export const SAFETY_NOTE = "Changing this field sends the save to a safety approver instead of publishing.";

export type DriverLookup = { id: string; code: string; name: string };

export type DispatchBlock = {
  code: string;
  kind: string;
  field: string;
  message: string;
  expiredOn?: string;
};

export type DriverRecord = {
  id: string;
  code: string;
  name: string;
  phone: string;
  dlNumber: string;
  dlValidTo: string;
  dlClass: string;
  firstLicensedOn: string;
  experienceYears: string;
  hazEndorsed: "" | "yes" | "no";
  hazEndorsementRef: string;
  hazEndorsementTo: string;
  homeShippingPointId: string;
  homeShippingPointName: string;
  hosRulesetCode: string;
  isActive: boolean;
  validFrom: string;
  validTo: string;
  reason: string;
  changeNote: string;
  status: string;
  versionNo: string;
  externalId: string;
  dispatchBlocks: DispatchBlock[];
};

export const EMPTY_DRIVER: Omit<DriverRecord, "id"> = {
  code: "",
  name: "",
  phone: "",
  dlNumber: "",
  dlValidTo: "",
  dlClass: "",
  firstLicensedOn: "",
  experienceYears: "",
  hazEndorsed: "",
  hazEndorsementRef: "",
  hazEndorsementTo: "",
  homeShippingPointId: "",
  homeShippingPointName: "",
  hosRulesetCode: "",
  isActive: true,
  validFrom: new Date().toISOString().slice(0, 10),
  validTo: "",
  reason: "New record",
  changeNote: "",
  status: "DRAFT",
  versionNo: "1",
  externalId: "",
  dispatchBlocks: [],
};

export function isPiiMasked(value: string) {
  return value.includes("*");
}

export function displayExperienceYears(value: string | number | null | undefined) {
  if (value == null || value === "") return "—";
  return String(value);
}

function parseBlocks(value: unknown): DispatchBlock[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) => ({
      code: textValue(item.code),
      kind: textValue(item.kind),
      field: textValue(item.field),
      message: textValue(item.message),
      expiredOn: dateValue(item.expiredOn) || undefined,
    }))
    .filter((item) => item.message);
}

export function mapDriver(item: Record<string, unknown>, terminals: DriverLookup[] = []): DriverRecord {
  const homeShippingPointId = textValue(item.homeShippingPointId);
  const terminal = terminals.find((entry) => entry.id === homeShippingPointId);
  const haz = item.hazEndorsed;
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    phone: textValue(item.phone),
    dlNumber: textValue(item.dlNumber),
    dlValidTo: dateValue(item.dlValidTo),
    dlClass: textValue(item.dlClass),
    firstLicensedOn: dateValue(item.firstLicensedOn),
    experienceYears: item.experienceYears == null || item.experienceYears === "" ? "" : String(item.experienceYears),
    hazEndorsed: haz === true || haz === "Yes" || haz === "yes" ? "yes" : haz === false || haz === "No" || haz === "no" ? "no" : "",
    hazEndorsementRef: textValue(item.hazEndorsementRef),
    hazEndorsementTo: dateValue(item.hazEndorsementTo),
    homeShippingPointId,
    homeShippingPointName: terminal ? `${terminal.code} · ${terminal.name}` : textValue(item.homeShippingPointName) || homeShippingPointId,
    hosRulesetCode: textValue(item.hosRulesetCode),
    isActive: item.isActive !== false && textValue(item.isActive) !== "No",
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason) || "New record",
    changeNote: textValue(item.changeNote),
    status: textValue(item.status) || "DRAFT",
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
    dispatchBlocks: parseBlocks(item.dispatchBlocks),
  };
}

export function validateDriverForm(values: Omit<DriverRecord, "id">) {
  const errors: Partial<Record<keyof Omit<DriverRecord, "id">, string>> = {};
  const code = values.code.trim().toUpperCase();
  if (!code) errors.code = "Driver Code is required.";
  else if (!CODE_RE.test(code)) errors.code = "Driver Code must be 1-40 uppercase letters, digits, or . _ - /.";
  if (!values.name.trim()) errors.name = "Driver Name is required.";
  if (!isPiiMasked(values.phone) && !values.phone.trim()) errors.phone = "Mobile is required.";
  if (!values.homeShippingPointId.trim()) errors.homeShippingPointId = "Home Terminal is required.";
  if (!isPiiMasked(values.dlNumber) && !values.dlNumber.trim()) errors.dlNumber = "Licence Number is required.";
  if (!values.dlValidTo.trim()) errors.dlValidTo = "Licence Valid To is required.";
  if (values.firstLicensedOn && values.dlValidTo && values.firstLicensedOn > values.dlValidTo) {
    errors.firstLicensedOn = "First Licensed On must be on or before Licence Valid To.";
  }
  if (values.hazEndorsed !== "yes" && values.hazEndorsed !== "no") {
    errors.hazEndorsed = "Hazardous Goods Endorsement is required.";
  }
  if (values.hazEndorsed === "yes") {
    if (!values.hazEndorsementRef.trim()) errors.hazEndorsementRef = "Endorsement Certificate Ref is required.";
    if (!values.hazEndorsementTo.trim()) errors.hazEndorsementTo = "Endorsement Valid To is required.";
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

export function toDriverBody(values: Omit<DriverRecord, "id">, versionNo?: number) {
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    dlValidTo: values.dlValidTo.trim(),
    dlClass: values.dlClass.trim() || null,
    firstLicensedOn: values.firstLicensedOn.trim() || null,
    hazEndorsed: values.hazEndorsed === "yes",
    homeShippingPointId: values.homeShippingPointId.trim(),
    hosRulesetCode: values.hosRulesetCode.trim() || null,
    isActive: values.isActive,
    validFrom: values.validFrom.trim(),
    validTo: values.validTo.trim() || null,
    reason: changeReason(values.reason),
    changeNote: values.changeNote.trim() || null,
  };
  if (!isPiiMasked(values.phone)) body.phone = values.phone.trim();
  if (!isPiiMasked(values.dlNumber)) body.dlNumber = values.dlNumber.trim().replace(/\s+/g, "").toUpperCase();
  if (values.hazEndorsed === "yes") {
    body.hazEndorsementRef = values.hazEndorsementRef.trim();
    body.hazEndorsementTo = values.hazEndorsementTo.trim();
  }
  if (versionNo) body.versionNo = versionNo;
  return body;
}

export type DriverListFilters = {
  q?: string;
  status?: string;
  homeShippingPointId?: string;
  hazEndorsed?: string;
  expiringWithinDays?: string;
};

export async function listPublishedShippingPoints(token: string): Promise<DriverLookup[]> {
  const parsed = await requestMdm(
    token,
    SHIPPING_POINT_LOOKUPS_URL,
    { method: "GET" },
    "Unable to load published shipping points.",
    "Unable to reach the shipping point service.",
  );
  const items = Array.isArray(parsed) ? parsed : listItems(parsed);
  return items
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) => ({
      id: textValue(item.id),
      code: textValue(item.code),
      name: textValue(item.name),
    }))
    .filter((item) => item.id);
}

export async function listDrivers(token: string, filters: DriverListFilters = {}, terminals: DriverLookup[] = []) {
  const url = new URL(DRIVERS_URL);
  url.searchParams.set("page", "1");
  url.searchParams.set("pageSize", "100");
  url.searchParams.set("sort", "updatedAt");
  if (filters.q?.trim()) url.searchParams.set("q", filters.q.trim());
  if (filters.status?.trim()) url.searchParams.set("status", filters.status.trim());
  if (filters.homeShippingPointId?.trim()) url.searchParams.set("homeShippingPointId", filters.homeShippingPointId.trim());
  if (filters.hazEndorsed === "true" || filters.hazEndorsed === "false") {
    url.searchParams.set("hazEndorsed", filters.hazEndorsed);
  }
  if (filters.expiringWithinDays?.trim()) url.searchParams.set("expiringWithinDays", filters.expiringWithinDays.trim());
  const parsed = await requestMdm(
    token,
    url.toString(),
    { method: "GET" },
    "Unable to load drivers.",
    "Unable to reach the driver service.",
  );
  return listItems(parsed)
    .map((item) => mapDriver(item, terminals))
    .filter((item) => item.id);
}

export async function getDriver(token: string, id: string, terminals: DriverLookup[] = []) {
  const parsed = await requestMdm(
    token,
    `${DRIVERS_URL}/${encodeURIComponent(id)}`,
    { method: "GET" },
    "Unable to load this driver.",
    "Unable to reach the driver service.",
  );
  const item = oneItem(parsed);
  if (!item) throw new Error("Driver was not found.");
  const record = mapDriver(item, terminals);
  if (!record.id) throw new Error("Driver was not found.");
  return record;
}

export async function createDriver(token: string, values: Omit<DriverRecord, "id">) {
  const parsed = await requestMdm(
    token,
    DRIVERS_URL,
    { method: "POST", body: JSON.stringify(toDriverBody(values)) },
    "Unable to create the driver.",
    "Unable to reach the driver service.",
  );
  return readCreatedId(parsed);
}

export async function updateDriver(token: string, id: string, values: Omit<DriverRecord, "id">) {
  const versionNo = Number(values.versionNo);
  await requestMdm(
    token,
    `${DRIVERS_URL}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(toDriverBody(values, Number.isInteger(versionNo) && versionNo > 0 ? versionNo : 1)),
    },
    "Unable to update the driver.",
    "Unable to reach the driver service.",
  );
}

export function isForbiddenError(error: unknown) {
  return error instanceof MdmClientError && error.status === 403;
}

export function isStaleVersionError(error: unknown) {
  return error instanceof MdmClientError && (error.code === "STALE_VERSION" || /record changed by another user/i.test(error.message));
}

export function isDlDuplicateError(error: unknown) {
  return error instanceof MdmClientError && error.code === "DL_NUMBER_DUPLICATE";
}
