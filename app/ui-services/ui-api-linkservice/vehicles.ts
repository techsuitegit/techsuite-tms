import type { TruckRecord } from "@/app/ui/modules/masters/truck-data";
import {
  apiUrl,
  asRecord,
  changeReason,
  compactBody,
  dateValue,
  DEFAULT_DIVISION_ID,
  DEFAULT_UOM_L_ID,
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

const URL = apiUrl("v1/mdm/vehicles");
const VEHICLE_CLASSES = ["BOBTAIL_LPG", "BOBTAIL_REFINED", "TRANSPORT_TRACTOR", "TANK_TRAILER", "CYLINDER_TRUCK"] as const;
const HAZMAT_CLASSES = ["CLASS_2_1", "CLASS_3", "COMBINED", "NON_HAZMAT"] as const;
const AXLE_CONFIGS = ["AXLE_2_RIGID", "AXLE_3_RIGID", "TRACTOR_TRI"] as const;

function mapVehicleClass(value: unknown) {
  return pickEnum(textValue(value), VEHICLE_CLASSES, {
    Tanker: "TANK_TRAILER",
    Tractor: "TRANSPORT_TRACTOR",
    Straight: "BOBTAIL_REFINED",
    Bobtail: "BOBTAIL_LPG",
    "Super B": "TANK_TRAILER",
    Pup: "CYLINDER_TRUCK",
  }, "TANK_TRAILER");
}

function mapHazmat(value: unknown) {
  const text = textValue(value);
  if (!text) return "";
  return pickEnum(text, HAZMAT_CLASSES, {
    "2.1": "CLASS_2_1",
    "3": "CLASS_3",
    CLASS_2_1: "CLASS_2_1",
    CLASS_3: "CLASS_3",
    COMBINED: "COMBINED",
    NON_HAZMAT: "NON_HAZMAT",
  }, "CLASS_3");
}

function mapAxle(value: unknown) {
  const text = textValue(value);
  if (!text) return "";
  return pickEnum(text, AXLE_CONFIGS, {
    "4x2": "AXLE_2_RIGID",
    "6x2": "TRACTOR_TRI",
    "6x4": "TRACTOR_TRI",
    "8x4": "AXLE_3_RIGID",
  }, "TRACTOR_TRI");
}

function mapCompartments(value: unknown): TruckRecord["compartments"] {
  if (!Array.isArray(value)) return [{ materialId: "", volume: "" }];
  const rows = value
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) => ({ materialId: textValue(item.materialId), volume: textValue(item.volume) }));
  return rows.length ? rows : [{ materialId: "", volume: "" }];
}

export function mapVehicle(item: Record<string, unknown>): TruckRecord {
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    plate: textValue(item.plate),
    vin: textValue(item.vin),
    make: textValue(item.make),
    model: textValue(item.model),
    modelYear: textValue(item.modelYear),
    vehicleClass: mapVehicleClass(item.vehicleClass),
    shippingPointId: textValue(item.shippingPointId),
    costCentreId: textValue(item.costCentreId),
    capacity: textValue(item.capacity),
    capacityUomId: textValue(item.capacityUomId),
    compartments: mapCompartments(item.compartments),
    gvwKg: textValue(item.gvwKg),
    tareKg: textValue(item.tareKg),
    heightM: textValue(item.heightM),
    lengthM: textValue(item.lengthM),
    hazmatClass: mapHazmat(item.hazmatClass),
    axleConfig: mapAxle(item.axleConfig),
    ptlMinPct: textValue(item.ptlMinPct),
    gpsDeviceId: textValue(item.gpsDeviceId),
    insuranceExpiry: dateValue(item.insuranceExpiry),
    fitnessExpiry: dateValue(item.fitnessExpiry),
    permitExpiry: dateValue(item.permitExpiry),
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    changeNote: textValue(item.changeNote),
    status: uiStatus(item.status),
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
  };
}

function toApiBody(values: Omit<TruckRecord, "id">, versionNo?: number) {
  const compartments = values.compartments
    .map((item, index) => ({
      seq: index + 1,
      materialId: optionalUuid(item.materialId),
      volume: optionalNumber(item.volume),
    }))
    .filter((item) => item.materialId || item.volume != null);
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    plate: values.plate.trim(),
    vin: values.vin.trim() || null,
    make: values.make.trim() || null,
    model: values.model.trim() || null,
    modelYear: optionalNumber(values.modelYear),
    vehicleClass: mapVehicleClass(values.vehicleClass),
    shippingPointId: optionalUuid(values.shippingPointId),
    divisionId: DEFAULT_DIVISION_ID,
    costCentreId: optionalUuid(values.costCentreId),
    capacity: optionalNumber(values.capacity),
    capacityUomId: optionalUuid(values.capacityUomId) ?? DEFAULT_UOM_L_ID,
    compartments,
    gvwKg: optionalNumber(values.gvwKg),
    tareKg: optionalNumber(values.tareKg),
    heightM: optionalNumber(values.heightM),
    lengthM: optionalNumber(values.lengthM),
    hazmatClass: mapHazmat(values.hazmatClass) || null,
    axleConfig: mapAxle(values.axleConfig) || null,
    ptlMinPct: optionalNumber(values.ptlMinPct),
    gpsDeviceId: values.gpsDeviceId.trim() || null,
    insuranceExpiry: values.insuranceExpiry.trim() || null,
    fitnessExpiry: values.fitnessExpiry.trim() || null,
    permitExpiry: values.permitExpiry.trim() || null,
    validFrom: values.validFrom,
    validTo: values.validTo.trim() || null,
    reason: changeReason("New record"),
    changeNote: values.changeNote.trim() || null,
    externalId: values.externalId.trim() || null,
  };
  if (typeof versionNo === "number") body.versionNo = versionNo;
  return compactBody(body);
}

async function request(token: string, url: string, init: RequestInit, fallback: string) {
  return requestMdm(token, url, init, fallback, "Unable to reach the vehicle service.");
}

export async function listVehicles(token: string): Promise<TruckRecord[]> {
  const parsed = await request(token, `${URL}?page=1&pageSize=100&sort=code`, { method: "GET" }, "Unable to load trucks.");
  return listItems(parsed).map(mapVehicle);
}

export async function getVehicle(token: string, id: string): Promise<TruckRecord> {
  try {
    const parsed = await request(token, `${URL}/${id}`, { method: "GET" }, "Unable to load truck.");
    const item = oneItem(parsed);
    if (item && textValue(item.id)) return mapVehicle(item);
  } catch {
    // Fall back to the list when GET-by-id is unavailable.
  }
  const found = (await listVehicles(token)).find((item) => item.id === id);
  if (!found) throw new Error("Truck was not found.");
  return found;
}

export async function createVehicle(token: string, values: Omit<TruckRecord, "id">) {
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
              code: attempt === 0 ? values.code : uniqueCode(values.code, "TRK"),
              externalId: attempt === 0 ? values.externalId : "",
            }),
          ),
        },
        "Unable to create truck.",
      );
      return readCreatedId(parsed);
    } catch (error) {
      lastError = error;
      if (!isConflictError(error)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Unable to create truck.");
}

export async function updateVehicle(token: string, id: string, values: Omit<TruckRecord, "id">) {
  const versionNo = Number(values.versionNo);
  await request(
    token,
    `${URL}/${id}`,
    { method: "PATCH", body: JSON.stringify(toApiBody(values, Number.isInteger(versionNo) ? versionNo : 1)) },
    "Unable to update truck.",
  );
}

export async function submitVehicle(token: string, id: string, reason = "New record") {
  await request(
    token,
    `${URL}/${id}/submit`,
    { method: "POST", body: JSON.stringify({ reason: changeReason(reason) }) },
    "Unable to submit truck.",
  );
}

export async function submitVehicleIfDraft(token: string, id: string, reason = "New record") {
  try {
    await submitVehicle(token, id, reason);
  } catch (error) {
    if (!isConflictError(error)) throw error;
  }
}
