import {
  apiUrl,
  asRecord,
  listItems,
  oneItem,
  requestMdm,
  textValue,
} from "@/app/ui-services/ui-api-linkservice/mdm-http";

const BASE = apiUrl("v1/ops/ranking");

export type RankingWeightComponent = {
  componentCode: string;
  weightMax: number;
  sequence: number;
  caption: string;
  zeroAtDays: number | null;
};

export type RankingWeightSet = {
  id: string;
  code: string;
  name: string;
  status: string;
  versionNo: number | string;
  orderingStrategy: string;
  totalWeightCheck: number | string;
  validFrom: string;
  validTo: string;
  components: RankingWeightComponent[];
};

export type RankingQueueItem = {
  orderId: string;
  orderNo: string;
  customerCode: string;
  customerName: string;
  materialCode: string;
  mode: string;
  dueDate: string;
  rankPosition: number | string;
  totalScore: number | string;
  riskBand: string;
  runOutDays: number | string;
  rankSource: string;
  orderValue: number | string;
  qualifiedQty: number | string;
  riskScore: number | string;
  valueScore: number | string;
  sizeScore: number | string;
  classScore: number | string;
  windowScore: number | string;
  classSource: string;
};

export type RankingKpis = {
  poolSize: number | string;
  totalDemand: number | string;
  totalDemandUomCode: string;
  excludedFlagged: number | string;
  excludedCannotEvaluate: number | string;
  fallbackClassUsed: number | string;
  fleetCapacityIndicator: string;
};

export type RankingRunSummary = {
  id: string;
  status: string;
  trigger: string;
  orderingStrategy: string;
  poolSize: number | string;
  finishedAt: string;
  weightSetVersionNo: number | string;
};

export type RankingQueueResult = {
  items: RankingQueueItem[];
  total: number;
  run: RankingRunSummary | null;
  kpis: RankingKpis;
};

function mapComponent(item: Record<string, unknown>): RankingWeightComponent {
  const zeroAt = item.zeroAtDays;
  return {
    componentCode: textValue(item.componentCode),
    weightMax: Number(item.weightMax ?? 0),
    sequence: Number(item.sequence ?? 0),
    caption: textValue(item.caption),
    zeroAtDays: zeroAt == null || zeroAt === "" ? null : Number(zeroAt),
  };
}

function mapWeightSet(item: Record<string, unknown>): RankingWeightSet {
  const components = Array.isArray(item.components)
    ? item.components
        .map((entry) => asRecord(entry))
        .filter((entry): entry is Record<string, unknown> => Boolean(entry))
        .map(mapComponent)
    : [];
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    status: textValue(item.status),
    versionNo: textValue(item.versionNo) || Number(item.versionNo ?? 0),
    orderingStrategy: textValue(item.orderingStrategy),
    totalWeightCheck: textValue(item.totalWeightCheck) || Number(item.totalWeightCheck ?? 0),
    validFrom: textValue(item.validFrom),
    validTo: textValue(item.validTo),
    components,
  };
}

function scorePart(item: Record<string, unknown>, key: string) {
  const components = asRecord(item.components);
  const raw = components?.[key] ?? item[`${key}Score`];
  if (raw == null || raw === "") return "";
  return textValue(raw) || Number(raw);
}

function mapQueueItem(item: Record<string, unknown>): RankingQueueItem {
  return {
    orderId: textValue(item.orderId),
    orderNo: textValue(item.orderNo),
    customerCode: textValue(item.customerCode),
    customerName: textValue(item.customerName),
    materialCode: textValue(item.materialCode),
    mode: textValue(item.mode),
    dueDate: textValue(item.dueDate),
    rankPosition: textValue(item.rankPosition) || Number(item.rankPosition ?? 0),
    totalScore: textValue(item.totalScore) || Number(item.totalScore ?? 0),
    riskBand: textValue(item.riskBand),
    runOutDays: textValue(item.runOutDays) || Number(item.runOutDays ?? 0),
    rankSource: textValue(item.rankSource),
    orderValue: textValue(item.orderValue) || Number(item.orderValue ?? 0),
    qualifiedQty: textValue(item.qualifiedQty) || Number(item.qualifiedQty ?? 0),
    riskScore: scorePart(item, "risk"),
    valueScore: scorePart(item, "value"),
    sizeScore: scorePart(item, "size"),
    classScore: scorePart(item, "class"),
    windowScore: scorePart(item, "window"),
    classSource: textValue(item.classSource),
  };
}

function mapRun(item: Record<string, unknown> | null): RankingRunSummary | null {
  if (!item) return null;
  return {
    id: textValue(item.id),
    status: textValue(item.status),
    trigger: textValue(item.trigger),
    orderingStrategy: textValue(item.orderingStrategy),
    poolSize: textValue(item.poolSize) || Number(item.poolSize ?? 0),
    finishedAt: textValue(item.finishedAt),
    weightSetVersionNo: textValue(item.weightSetVersionNo) || Number(item.weightSetVersionNo ?? 0),
  };
}

function mapKpis(item: Record<string, unknown> | null): RankingKpis {
  return {
    poolSize: textValue(item?.poolSize) || Number(item?.poolSize ?? 0),
    totalDemand: textValue(item?.totalDemand) || Number(item?.totalDemand ?? 0),
    totalDemandUomCode: textValue(item?.totalDemandUomCode),
    excludedFlagged: textValue(item?.excludedFlagged) || Number(item?.excludedFlagged ?? 0),
    excludedCannotEvaluate:
      textValue(item?.excludedCannotEvaluate) || Number(item?.excludedCannotEvaluate ?? 0),
    fallbackClassUsed: textValue(item?.fallbackClassUsed) || Number(item?.fallbackClassUsed ?? 0),
    fleetCapacityIndicator: textValue(item?.fleetCapacityIndicator),
  };
}

export async function fetchRankingWeightSets(token: string, status?: string) {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  const parsed = await requestMdm(
    token,
    `${BASE}/weight-sets${query}`,
    { method: "GET" },
    "Unable to load ranking weight sets.",
    "Ranking API is unreachable.",
  );
  return listItems(parsed).map(mapWeightSet);
}

export async function fetchRankingWeightSet(token: string, id: string) {
  const parsed = await requestMdm(
    token,
    `${BASE}/weight-sets/${encodeURIComponent(id)}`,
    { method: "GET" },
    "Unable to load ranking weight set.",
    "Ranking API is unreachable.",
  );
  const item = oneItem(parsed) ?? asRecord(parsed);
  if (!item?.id) throw new Error("Weight set was not found.");
  return mapWeightSet(item);
}

export async function fetchRankingQueue(token: string, page = 1, pageSize = 50) {
  const parsed = await requestMdm(
    token,
    `${BASE}/queue?page=${page}&pageSize=${pageSize}`,
    { method: "GET" },
    "Unable to load ranking queue.",
    "Ranking API is unreachable.",
  );
  const root = asRecord(parsed) ?? {};
  return {
    items: listItems(parsed).map(mapQueueItem),
    total: Number(root.total ?? 0),
    run: mapRun(asRecord(root.run)),
    kpis: mapKpis(asRecord(root.kpis)),
  } satisfies RankingQueueResult;
}

export async function runRanking(token: string, trigger: "ON_DEMAND" | "AFTER_QUALIFICATION" | "SCHEDULE" | "API" = "ON_DEMAND") {
  const parsed = await requestMdm(
    token,
    `${BASE}/runs`,
    {
      method: "POST",
      body: JSON.stringify({ trigger }),
    },
    "Unable to run ranking.",
    "Ranking API is unreachable.",
  );
  const root = asRecord(parsed) ?? {};
  return {
    run: mapRun(asRecord(root.run) ?? asRecord(root)),
    items: listItems(parsed).map(mapQueueItem),
  };
}
