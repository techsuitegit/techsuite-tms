import type { CostCenterRecord } from "@/app/ui/modules/masters/cost-center-data";
import {
  apiUrl,
  asRecord,
  changeReason,
  dateValue,
  listItems,
  oneItem,
  optionalNumber,
  pickEnum,
  requestMdm,
  textValue,
  yesNo,
} from "@/app/ui-services/ui-api-linkservice/mdm-http";

const COST_CENTRES_URL = apiUrl("v1/mdm/cost-centres");

const COST_CENTRE_TYPES = ["DELIVERY", "FLEET", "DEPOT", "SALES", "ADMIN", "SERVICE"] as const;

const TYPE_ALIASES: Record<string, (typeof COST_CENTRE_TYPES)[number]> = {
  Operating: "DELIVERY",
  Capital: "ADMIN",
  Overhead: "ADMIN",
  Project: "SERVICE",
  Fleet: "FLEET",
};

export function mapCostCentre(item: Record<string, unknown>): CostCenterRecord {
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    divisionId: textValue(item.divisionId),
    shippingPointId: textValue(item.shippingPointId),
    type: textValue(item.type),
    budgetOwner: textValue(item.budgetOwner),
    defaultGl: textValue(item.defaultGl),
    annualBudget: item.annualBudget == null ? "" : String(item.annualBudget),
    active: yesNo(item.active),
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason),
    changeNote: textValue(item.changeNote),
    status: textValue(item.status) || "DRAFT",
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
  };
}

function toBody(values: Omit<CostCenterRecord, "id">, versionNo?: number) {
  const shippingPointId = values.shippingPointId.trim();
  return {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    divisionId: values.divisionId.trim(),
    shippingPointId: shippingPointId || null,
    type: pickEnum(values.type, COST_CENTRE_TYPES, TYPE_ALIASES, "DELIVERY"),
    budgetOwner: values.budgetOwner.trim() || null,
    defaultGl: values.defaultGl.trim() || null,
    annualBudget: optionalNumber(values.annualBudget),
    active: values.active === "Yes",
    validFrom: values.validFrom.trim(),
    validTo: values.validTo.trim() || null,
    reason: changeReason(values.reason),
    changeNote: values.changeNote.trim() || null,
    externalId: values.externalId.trim() || null,
    ...(versionNo ? { versionNo } : {}),
  };
}

export async function listCostCentres(token: string): Promise<CostCenterRecord[]> {
  const rows: CostCenterRecord[] = [];
  let page = 1;
  let total = Number.POSITIVE_INFINITY;
  while (rows.length < total && page <= 20) {
    const parsed = await requestMdm(
      token,
      `${COST_CENTRES_URL}?page=${page}&pageSize=100`,
      { method: "GET" },
      "Unable to load cost centres.",
      "Unable to reach the cost centre service.",
    );
    const root = asRecord(parsed) ?? {};
    const reported = Number(root.total);
    total = Number.isFinite(reported) ? reported : rows.length;
    const items = listItems(parsed).map(mapCostCentre).filter((item) => item.id);
    if (!items.length) break;
    rows.push(...items);
    page += 1;
  }
  return rows;
}

export async function getCostCentre(token: string, id: string): Promise<CostCenterRecord> {
  const parsed = await requestMdm(
    token,
    `${COST_CENTRES_URL}/${encodeURIComponent(id)}`,
    { method: "GET" },
    "Unable to load this cost centre.",
    "Unable to reach the cost centre service.",
  );
  const item = oneItem(parsed);
  if (!item) throw new Error("Cost centre was not found.");
  const record = mapCostCentre(item);
  if (!record.id) throw new Error("Cost centre was not found.");
  return record;
}

export async function createCostCentre(token: string, values: Omit<CostCenterRecord, "id">) {
  const parsed = await requestMdm(
    token,
    COST_CENTRES_URL,
    { method: "POST", body: JSON.stringify(toBody(values)) },
    "Unable to create the cost centre.",
    "Unable to reach the cost centre service.",
  );
  const item = oneItem(parsed);
  return item ? mapCostCentre(item) : null;
}

export async function updateCostCentre(token: string, id: string, values: Omit<CostCenterRecord, "id">) {
  const versionNo = Number(values.versionNo);
  const parsed = await requestMdm(
    token,
    `${COST_CENTRES_URL}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(toBody(values, Number.isInteger(versionNo) && versionNo > 0 ? versionNo : 1)),
    },
    "Unable to update the cost centre.",
    "Unable to reach the cost centre service.",
  );
  const item = oneItem(parsed);
  return item ? mapCostCentre(item) : null;
}
