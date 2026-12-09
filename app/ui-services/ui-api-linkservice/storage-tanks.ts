import type { StorageTankRecord } from "@/app/ui/modules/masters/storage-tank-data";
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

const URL = apiUrl("v1/mdm/storage-tanks");
const OWNERSHIPS = ["OWN", "CUSTOMER", "SUPPLIER"] as const;

function mapOwnership(value: unknown) {
  return pickEnum(textValue(value), OWNERSHIPS, {
    Owned: "OWN",
    OWN: "OWN",
    Customer: "CUSTOMER",
    CUSTOMER: "CUSTOMER",
    Vendor: "SUPPLIER",
    Leased: "SUPPLIER",
    SUPPLIER: "SUPPLIER",
  }, "OWN");
}

export function mapStorageTank(item: Record<string, unknown>): StorageTankRecord {
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    ownership: mapOwnership(item.ownership),
    materialId: textValue(item.materialId),
    legalEntityId: textValue(item.legalEntityId),
    shippingPointId: textValue(item.shippingPointId),
    customerCode: textValue(item.customerCode),
    vendorId: textValue(item.vendorId),
    dispatcherPointId: textValue(item.dispatcherPointId),
    capacityL: textValue(item.capacityL),
    safeFillL: textValue(item.safeFillL),
    safetyStockL: textValue(item.safetyStockL),
    reorderL: textValue(item.reorderL),
    capacityUomId: textValue(item.capacityUomId),
    gaugeType: textValue(item.gaugeType),
    gaugeDeviceRef: textValue(item.gaugeDeviceRef),
    lastCalibration: dateValue(item.lastCalibration),
    inspectionDue: dateValue(item.inspectionDue),
    certificate: textValue(item.certificate),
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    changeNote: textValue(item.changeNote),
    status: uiStatus(item.status),
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
  };
}

function toApiBody(values: Omit<StorageTankRecord, "id">, versionNo?: number) {
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    ownership: mapOwnership(values.ownership),
    materialId: optionalUuid(values.materialId),
    legalEntityId: optionalUuid(values.legalEntityId),
    shippingPointId: optionalUuid(values.shippingPointId),
    customerCode: values.customerCode.trim() || null,
    vendorId: optionalUuid(values.vendorId),
    dispatcherPointId: optionalUuid(values.dispatcherPointId),
    capacityL: optionalNumber(values.capacityL),
    safeFillL: optionalNumber(values.safeFillL),
    safetyStockL: optionalNumber(values.safetyStockL),
    reorderL: optionalNumber(values.reorderL),
    capacityUomId: optionalUuid(values.capacityUomId),
    gaugeType: values.gaugeType.trim() || null,
    gaugeDeviceRef: values.gaugeDeviceRef.trim() || null,
    lastCalibration: values.lastCalibration.trim() || null,
    inspectionDue: values.inspectionDue.trim() || null,
    certificate: values.certificate.trim() || null,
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
  return requestMdm(token, url, init, fallback, "Unable to reach the storage tank service.");
}

export async function listStorageTanks(token: string): Promise<StorageTankRecord[]> {
  const parsed = await request(token, `${URL}?page=1&pageSize=100&sort=code`, { method: "GET" }, "Unable to load storage tanks.");
  return listItems(parsed).map(mapStorageTank);
}

export async function getStorageTank(token: string, id: string): Promise<StorageTankRecord> {
  try {
    const parsed = await request(token, `${URL}/${id}`, { method: "GET" }, "Unable to load storage tank.");
    const item = oneItem(parsed);
    if (item && textValue(item.id)) return mapStorageTank(item);
  } catch {
    // Fall back to the list when GET-by-id is unavailable.
  }
  const found = (await listStorageTanks(token)).find((item) => item.id === id);
  if (!found) throw new Error("Storage tank was not found.");
  return found;
}

export async function createStorageTank(token: string, values: Omit<StorageTankRecord, "id">) {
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
              code: attempt === 0 ? values.code : uniqueCode(values.code, "TK"),
              externalId: attempt === 0 ? values.externalId : "",
            }),
          ),
        },
        "Unable to create storage tank.",
      );
      return readCreatedId(parsed);
    } catch (error) {
      lastError = error;
      if (!isConflictError(error)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Unable to create storage tank.");
}

export async function updateStorageTank(token: string, id: string, values: Omit<StorageTankRecord, "id">) {
  const versionNo = Number(values.versionNo);
  await request(
    token,
    `${URL}/${id}`,
    { method: "PATCH", body: JSON.stringify(toApiBody(values, Number.isInteger(versionNo) ? versionNo : 1)) },
    "Unable to update storage tank.",
  );
}

export async function submitStorageTank(token: string, id: string, reason = "New record") {
  await request(
    token,
    `${URL}/${id}/submit`,
    { method: "POST", body: JSON.stringify({ reason: changeReason(reason) }) },
    "Unable to submit storage tank.",
  );
}

export async function submitStorageTankIfDraft(token: string, id: string, reason = "New record") {
  try {
    await submitStorageTank(token, id, reason);
  } catch (error) {
    if (!isConflictError(error)) throw error;
  }
}
