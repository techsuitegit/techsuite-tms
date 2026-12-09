import type { CylinderRecord } from "@/app/ui/modules/masters/cylinder-data";
import {
  apiUrl,
  changeReason,
  compactBody,
  dateValue,
  isConflictError,
  listItems,
  oneItem,
  optionalNumber,
  optionalUuid,
  pickEnum,
  readCreatedId,
  requestMdm,
  textValue,
  uiStatus,
  uniqueCode,
} from "@/app/ui-services/ui-api-linkservice/mdm-http";

const URL = apiUrl("v1/mdm/cylinders");
const SIZES = ["LB20_KG9", "LB30_KG14", "LB40_KG18", "LB100_KG45"] as const;
const VALVES = ["OPD", "POL", "ACME"] as const;
const CUSTODY = ["PLANT", "TRUCK", "CUSTOMER", "IN_TRANSIT", "MAINTENANCE"] as const;

function mapSize(value: unknown) {
  return pickEnum(textValue(value), SIZES, {
    "9kg": "LB20_KG9",
    "14kg": "LB30_KG14",
    "19kg": "LB40_KG18",
    "45kg": "LB100_KG45",
    "90kg": "LB100_KG45",
  }, "LB40_KG18");
}

function mapValve(value: unknown) {
  const text = textValue(value);
  if (!text) return "";
  return pickEnum(text, VALVES, { QCC: "OPD", OPSO: "OPD", Handwheel: "ACME", POL: "POL", OPD: "OPD", ACME: "ACME" }, "POL");
}

function mapCustody(value: unknown) {
  return pickEnum(textValue(value), CUSTODY, {
    Empty: "PLANT",
    Full: "PLANT",
    "At plant": "PLANT",
    "In transit": "IN_TRANSIT",
    "At customer": "CUSTOMER",
    Quarantine: "MAINTENANCE",
  }, "PLANT");
}

export function mapCylinder(item: Record<string, unknown>): CylinderRecord {
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    serial: textValue(item.serial),
    rfid: textValue(item.rfid),
    size: mapSize(item.size),
    materialId: textValue(item.materialId),
    tareKg: textValue(item.tareKg),
    fillCapacity: textValue(item.fillCapacity),
    valveType: mapValve(item.valveType),
    requalificationDue: dateValue(item.requalificationDue),
    custodyState: mapCustody(item.custodyState),
    locationText: textValue(item.locationText),
    shippingPointId: textValue(item.shippingPointId),
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: changeReason(textValue(item.reason)),
    changeNote: textValue(item.changeNote),
    status: uiStatus(item.status),
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
  };
}

function toApiBody(values: Omit<CylinderRecord, "id">, versionNo?: number) {
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    serial: values.serial.trim(),
    rfid: values.rfid.trim() || null,
    size: mapSize(values.size),
    materialId: optionalUuid(values.materialId),
    tareKg: optionalNumber(values.tareKg),
    fillCapacity: optionalNumber(values.fillCapacity),
    valveType: mapValve(values.valveType) || null,
    requalificationDue: values.requalificationDue,
    custodyState: mapCustody(values.custodyState),
    locationText: values.locationText.trim() || null,
    shippingPointId: optionalUuid(values.shippingPointId),
    validFrom: values.validFrom,
    validTo: values.validTo.trim() || null,
    reason: changeReason(values.reason),
    changeNote: values.changeNote.trim() || null,
    externalId: values.externalId.trim() || null,
  };
  if (typeof versionNo === "number") body.versionNo = versionNo;
  return compactBody(body);
}

async function request(token: string, url: string, init: RequestInit, fallback: string) {
  return requestMdm(token, url, init, fallback, "Unable to reach the cylinder service.");
}

export async function listCylinders(token: string): Promise<CylinderRecord[]> {
  const parsed = await request(token, `${URL}?page=1&pageSize=100&sort=code`, { method: "GET" }, "Unable to load cylinders.");
  return listItems(parsed).map(mapCylinder);
}

export async function getCylinder(token: string, id: string): Promise<CylinderRecord> {
  try {
    const parsed = await request(token, `${URL}/${id}`, { method: "GET" }, "Unable to load cylinder.");
    const item = oneItem(parsed);
    if (item && textValue(item.id)) return mapCylinder(item);
  } catch {
    // Fall back to the list when GET-by-id is unavailable.
  }
  const found = (await listCylinders(token)).find((item) => item.id === id);
  if (!found) throw new Error("Cylinder was not found.");
  return found;
}

export async function createCylinder(token: string, values: Omit<CylinderRecord, "id">) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const parsed = await request(
        token,
        URL,
        {
          method: "POST",
          body: JSON.stringify(
            toApiBody({
              ...values,
              code: attempt === 0 ? values.code : uniqueCode(values.code, "CYL"),
              serial: attempt === 0 ? values.serial : `${values.serial}-${attempt}`,
              externalId: attempt === 0 ? values.externalId : "",
            }),
          ),
        },
        "Unable to create cylinder.",
      );
      return readCreatedId(parsed);
    } catch (error) {
      lastError = error;
      if (!isConflictError(error)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Unable to create cylinder.");
}

export async function updateCylinder(token: string, id: string, values: Omit<CylinderRecord, "id">) {
  const versionNo = Number(values.versionNo);
  await request(
    token,
    `${URL}/${id}`,
    { method: "PATCH", body: JSON.stringify(toApiBody(values, Number.isInteger(versionNo) ? versionNo : 1)) },
    "Unable to update cylinder.",
  );
}

export async function submitCylinder(token: string, id: string, reason = "New record") {
  await request(
    token,
    `${URL}/${id}/submit`,
    { method: "POST", body: JSON.stringify({ reason: changeReason(reason) }) },
    "Unable to submit cylinder.",
  );
}

export async function submitCylinderIfDraft(token: string, id: string, reason = "New record") {
  try {
    await submitCylinder(token, id, reason);
  } catch (error) {
    if (!isConflictError(error)) throw error;
  }
}
