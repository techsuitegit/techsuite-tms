import type { TerminalRecord } from "@/app/ui/modules/masters/terminal-data";
import {
  apiUrl,
  asRecord,
  changeReason,
  dateValue,
  listItems,
  oneItem,
  optionalNumber,
  requestMdm,
  textValue,
  yesNo,
} from "@/app/ui-services/ui-api-linkservice/mdm-http";

const TERMINALS_URL = apiUrl("v1/mdm/terminals");

function listText(value: unknown) {
  return Array.isArray(value) ? value.map(textValue).filter(Boolean).join(", ") : textValue(value);
}

export function mapTerminal(item: Record<string, unknown>): TerminalRecord {
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    ownership: textValue(item.ownership),
    shippingPointCode: textValue(item.shippingPointCode) || textValue(item.shippingPointId),
    vendorCode: textValue(item.vendorCode) || textValue(item.vendorId),
    isParent: yesNo(item.isParent),
    address: textValue(item.address),
    countryName: textValue(item.countryName) || textValue(item.countryId),
    stateName: textValue(item.stateName) || textValue(item.stateCode),
    cityName: textValue(item.cityName) || textValue(item.cityCode),
    pincode: textValue(item.pincode),
    latitude: textValue(item.latitude),
    longitude: textValue(item.longitude),
    productsAvailable: listText(item.productsAvailable),
    rackPriceRef: textValue(item.rackPriceRef),
    freightToSp: textValue(item.freightToSp),
    hazmatClass: textValue(item.hazmatClass),
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason),
    changeNote: textValue(item.changeNote),
    status: textValue(item.status) || "DRAFT",
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
  };
}

function productsFromForm(value: string): string[] | null {
  const items = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length ? items : null;
}

function toBody(values: Omit<TerminalRecord, "id">, versionNo?: number) {
  return {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    ownership: values.ownership.trim() || null,
    shippingPointCode: values.shippingPointCode.trim() || null,
    vendorCode: values.vendorCode.trim() || null,
    isParent: values.isParent === "Yes",
    address: values.address.trim() || null,
    countryName: values.countryName.trim() || null,
    stateName: values.stateName.trim() || null,
    cityName: values.cityName.trim() || null,
    pincode: values.pincode.trim() || null,
    latitude: optionalNumber(values.latitude),
    longitude: optionalNumber(values.longitude),
    productsAvailable: productsFromForm(values.productsAvailable),
    rackPriceRef: values.rackPriceRef.trim() || null,
    freightToSp: optionalNumber(values.freightToSp),
    hazmatClass: values.hazmatClass.trim() || null,
    validFrom: values.validFrom.trim(),
    validTo: values.validTo.trim() || null,
    reason: changeReason(values.reason),
    changeNote: values.changeNote.trim() || null,
    externalId: values.externalId.trim() || null,
    ...(versionNo ? { versionNo } : {}),
  };
}

export async function listTerminals(token: string): Promise<TerminalRecord[]> {
  const rows: TerminalRecord[] = [];
  let page = 1;
  let total = Number.POSITIVE_INFINITY;
  while (rows.length < total && page <= 20) {
    const parsed = await requestMdm(
      token,
      `${TERMINALS_URL}?page=${page}&pageSize=100`,
      { method: "GET" },
      "Unable to load terminals.",
      "Unable to reach the terminal service.",
    );
    const root = asRecord(parsed) ?? {};
    const reported = Number(root.total);
    total = Number.isFinite(reported) ? reported : rows.length;
    const items = listItems(parsed).map(mapTerminal).filter((item) => item.id);
    if (!items.length) break;
    rows.push(...items);
    page += 1;
  }
  return rows;
}

export async function getTerminal(token: string, id: string): Promise<TerminalRecord> {
  const parsed = await requestMdm(
    token,
    `${TERMINALS_URL}/${encodeURIComponent(id)}`,
    { method: "GET" },
    "Unable to load this terminal.",
    "Unable to reach the terminal service.",
  );
  const item = oneItem(parsed);
  if (!item) throw new Error("Terminal was not found.");
  const record = mapTerminal(item);
  if (!record.id) throw new Error("Terminal was not found.");
  return record;
}

export async function createTerminal(token: string, values: Omit<TerminalRecord, "id">) {
  const parsed = await requestMdm(
    token,
    TERMINALS_URL,
    { method: "POST", body: JSON.stringify(toBody(values)) },
    "Unable to create the terminal.",
    "Unable to reach the terminal service.",
  );
  const item = oneItem(parsed);
  return item ? mapTerminal(item) : null;
}

export async function updateTerminal(token: string, id: string, values: Omit<TerminalRecord, "id">) {
  const versionNo = Number(values.versionNo);
  const parsed = await requestMdm(
    token,
    `${TERMINALS_URL}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(toBody(values, Number.isInteger(versionNo) && versionNo > 0 ? versionNo : 1)),
    },
    "Unable to update the terminal.",
    "Unable to reach the terminal service.",
  );
  const item = oneItem(parsed);
  return item ? mapTerminal(item) : null;
}
