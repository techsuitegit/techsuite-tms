import type { HaulierRecord } from "@/app/ui/modules/masters/haulier-data";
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
  uniqueCode,
  yesNo,
} from "@/app/ui-services/ui-api-linkservice/mdm-http";

function apiStatus(value: unknown): HaulierRecord["status"] {
  const status = textValue(value).toUpperCase();
  if (status === "PUBLISHED" || status === "ACTIVE") return "PUBLISHED";
  if (status === "PENDING") return "PENDING";
  if (status === "REJECTED") return "REJECTED";
  return "DRAFT";
}

const URL = apiUrl("v1/mdm/hauliers");
const VEHICLE_TYPES = ["BOBTAIL_LPG", "BOBTAIL_REFINED", "TRANSPORT_TRACTOR", "TANK_TRAILER", "CYLINDER_TRUCK"] as const;
const RATE_BASES = ["PER_TRIP", "PER_KM", "PER_TONNE", "PER_HOUR", "PER_LITRE"] as const;

function mapVehicleType(value: unknown) {
  return pickEnum(textValue(value), VEHICLE_TYPES, {
    "Bulk tanker": "TANK_TRAILER",
    Bobtail: "BOBTAIL_LPG",
    Tractor: "TRANSPORT_TRACTOR",
    "Cylinder truck": "CYLINDER_TRUCK",
  }, "BOBTAIL_LPG");
}

function mapRateBasis(value: unknown) {
  return pickEnum(textValue(value), RATE_BASES, {
    "Per litre": "PER_LITRE",
    "Per km": "PER_KM",
    "Per hour": "PER_HOUR",
    "Per trip": "PER_TRIP",
    "Per tonne": "PER_TONNE",
  }, "PER_LITRE");
}

function zoneText(value: unknown) {
  if (Array.isArray(value)) return value.map((item) => textValue(item)).filter(Boolean).join(",");
  return textValue(value);
}

function zoneIds(value: string) {
  const ids = value
    .split(/[,\s]+/)
    .map((item) => optionalUuid(item))
    .filter((item): item is string => Boolean(item));
  return ids.length ? ids : null;
}

export function mapHaulier(item: Record<string, unknown>): HaulierRecord {
  const vehicleTypes = Array.isArray(item.vehicleTypes) ? item.vehicleTypes : [];
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    registration: textValue(item.registration),
    dispatchContact: textValue(item.dispatchContact),
    dispatchPhone: textValue(item.dispatchPhone),
    email: textValue(item.email),
    vehicleType: mapVehicleType(vehicleTypes[0] ?? item.vehicleType),
    unitsAvailable: textValue(item.unitsAvailable),
    zoneIds: zoneText(item.zoneIds),
    hazmatCertified: yesNo(item.hazmatCertified),
    rateBasis: mapRateBasis(item.rateBasis),
    rate: textValue(item.rate),
    minCharge: textValue(item.minCharge),
    demurrage: textValue(item.demurrage),
    fuelSurcharge: textValue(item.fuelSurcharge),
    contractStart: dateValue(item.contractStart),
    contractEnd: dateValue(item.contractEnd),
    insuranceExpiry: dateValue(item.insuranceExpiry),
    paymentTermsText: textValue(item.paymentTermsText),
    rating: textValue(item.rating),
    onTimePct: textValue(item.onTimePct),
    accuracyPvt: textValue(item.accuracyPct ?? item.accuracyPvt),
    tripsYtd: textValue(item.tripsYtd),
    volumeYtd: textValue(item.volumeYtd),
    notes: textValue(item.notes),
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: changeReason(textValue(item.reason)),
    changeNote: textValue(item.changeNote),
    status: apiStatus(item.status),
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
  };
}

function toApiBody(values: Omit<HaulierRecord, "id">, versionNo?: number) {
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    registration: values.registration.trim() || null,
    dispatchContact: values.dispatchContact.trim() || null,
    dispatchPhone: values.dispatchPhone.trim() || null,
    email: values.email.trim() || null,
    vehicleTypes: [mapVehicleType(values.vehicleType)],
    unitsAvailable: optionalNumber(values.unitsAvailable),
    zoneIds: zoneIds(values.zoneIds),
    hazmatCertified: values.hazmatCertified === "Yes",
    rateBasis: mapRateBasis(values.rateBasis),
    rate: optionalNumber(values.rate),
    minCharge: optionalNumber(values.minCharge),
    demurrage: optionalNumber(values.demurrage),
    fuelSurcharge: optionalNumber(values.fuelSurcharge),
    surchargeUnit: values.fuelSurcharge.includes("%") ? "PCT" : "AMT",
    contractStart: values.contractStart,
    contractEnd: values.contractEnd,
    insuranceExpiry: values.insuranceExpiry.trim() || null,
    paymentTermsText: values.paymentTermsText.trim() || null,
    rating: optionalNumber(values.rating),
    onTimePct: optionalNumber(values.onTimePct),
    accuracyPct: optionalNumber(values.accuracyPvt),
    tripsYtd: optionalNumber(values.tripsYtd),
    volumeYtd: optionalNumber(values.volumeYtd),
    notes: values.notes.trim() || null,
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
  return requestMdm(token, url, init, fallback, "Unable to reach the haulier service.");
}

export async function listHauliers(token: string): Promise<HaulierRecord[]> {
  const parsed = await request(token, `${URL}?page=1&pageSize=100&sort=code`, { method: "GET" }, "Unable to load hauliers.");
  return listItems(parsed).map(mapHaulier);
}

export async function getHaulier(token: string, id: string): Promise<HaulierRecord> {
  try {
    const parsed = await request(token, `${URL}/${id}`, { method: "GET" }, "Unable to load haulier.");
    const item = oneItem(parsed);
    if (item && textValue(item.id)) return mapHaulier(item);
  } catch {
    // Fall back to the list when GET-by-id is unavailable.
  }
  const found = (await listHauliers(token)).find((item) => item.id === id);
  if (!found) throw new Error("Haulier was not found.");
  return found;
}

export async function createHaulier(token: string, values: Omit<HaulierRecord, "id">) {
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
              code: attempt === 0 ? values.code : uniqueCode(values.code, "HLR"),
              externalId: attempt === 0 ? values.externalId : "",
            }),
          ),
        },
        "Unable to create haulier.",
      );
      return readCreatedId(parsed);
    } catch (error) {
      lastError = error;
      if (!isConflictError(error)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Unable to create haulier.");
}

export async function updateHaulier(token: string, id: string, values: Omit<HaulierRecord, "id">) {
  const versionNo = Number(values.versionNo);
  await request(
    token,
    `${URL}/${id}`,
    { method: "PATCH", body: JSON.stringify(toApiBody(values, Number.isInteger(versionNo) ? versionNo : 1)) },
    "Unable to update haulier.",
  );
}

export async function submitHaulier(token: string, id: string, reason = "New record") {
  await request(
    token,
    `${URL}/${id}/submit`,
    { method: "POST", body: JSON.stringify({ reason: changeReason(reason) }) },
    "Unable to submit haulier.",
  );
}

export async function approveHaulier(token: string, id: string, note = "Published from masters") {
  await request(
    token,
    `${URL}/${id}/approve`,
    { method: "POST", body: JSON.stringify({ note }) },
    "Unable to publish haulier.",
  );
}

export async function submitHaulierIfDraft(token: string, id: string, reason = "New record") {
  try {
    await submitHaulier(token, id, reason);
  } catch (error) {
    if (!isConflictError(error)) throw error;
  }
}

export async function publishHaulier(token: string, id: string, status: string, reason = "New record") {
  const current = status.trim().toUpperCase();
  if (current === "PUBLISHED" || current === "ACTIVE") return;
  if (current === "PENDING") {
    await approveHaulier(token, id);
    return;
  }
  if (current === "DRAFT" || current === "INACTIVE") {
    await submitHaulierIfDraft(token, id, reason);
    await approveHaulier(token, id);
    return;
  }
  throw new Error("This haulier cannot be published from the current status.");
}
