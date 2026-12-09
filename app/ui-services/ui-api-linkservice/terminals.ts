import type { TerminalRecord } from "@/app/ui/modules/masters/terminal-data";
import { apiUrl, asRecord, dateValue, listItems, requestMdm, textValue, yesNo } from "@/app/ui-services/ui-api-linkservice/mdm-http";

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
