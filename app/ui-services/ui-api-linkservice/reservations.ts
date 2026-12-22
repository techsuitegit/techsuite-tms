import {
  apiUrl,
  asRecord,
  listItems,
  oneItem,
  requestMdm,
  textValue,
} from "@/app/ui-services/ui-api-linkservice/mdm-http";

const BASE = apiUrl("v1/ops/reservations");
const STOCK_BASE = apiUrl("v1/ops/terminal-stock");

export type ReservationRecord = {
  id: string;
  reservationNo: string;
  orderId: string;
  orderNo: string;
  customerName: string;
  customerCode: string;
  terminalId: string;
  terminalName: string;
  terminalCode: string;
  materialCode: string;
  materialName: string;
  reservedQty: string;
  reservedQtyUom: string;
  requestedQty: string;
  qualifiedQty: string;
  terminalRacksProduct: string;
  terminalPesoValidToDate: string;
  reserveDate: string;
  expiresAt: string;
  status: string;
  reasonCode: string;
  reasonText: string;
};

export type ReservationReasonCode = {
  code: string;
  label: string;
  appliesTo: string;
};

export type StockDeclaration = {
  id: string;
  revisionNo: string;
  isCurrent: boolean;
  terminalCode: string;
  materialCode: string;
  availabilityDate: string;
  declaredQty: string;
  uomCode: string;
};

export type ReservationOrder = {
  id: string;
  orderNo: string;
  customerName: string;
  customerCode: string;
  dueDate: string;
  requestedQty: string;
  requestedQtyUom: string;
  qualifiedQty: string;
  storageTankId: string;
  storageTankCode: string;
};

export type ReservationEvent = {
  id: string;
  seq: string;
  eventType: string;
  reasonText: string;
  occurredAt: string;
  candidates: Record<string, unknown>[];
};

export type TerminalStockPosition = {
  id: string;
  terminalId: string;
  terminalCode: string;
  terminalName: string;
  materialId: string;
  materialCode: string;
  availabilityDate: string;
  declaredQty: string;
  committedQty: string;
  availableQty: string;
  uomCode: string;
};

function mapReservation(item: Record<string, unknown>): ReservationRecord {
  return {
    id: textValue(item.id),
    reservationNo: textValue(item.reservationNo),
    orderId: textValue(item.orderId),
    orderNo: textValue(item.orderNo),
    customerName: textValue(item.customerName),
    customerCode: textValue(item.customerCode),
    terminalId: textValue(item.terminalId),
    terminalName: textValue(item.terminalName),
    terminalCode: textValue(item.terminalCode),
    materialCode: textValue(item.materialCode),
    materialName: textValue(item.materialName),
    reservedQty: textValue(item.reservedQty) || String(item.reservedQty ?? ""),
    reservedQtyUom: textValue(item.reservedQtyUom),
    requestedQty: qtyValue(item.requestedQty),
    qualifiedQty: qtyValue(item.qualifiedQty),
    terminalRacksProduct:
      item.terminalRacksProduct === true ? "Yes" : item.terminalRacksProduct === false ? "No" : textValue(item.terminalRacksProduct),
    terminalPesoValidToDate: textValue(item.terminalPesoValidToDate),
    reserveDate: textValue(item.reserveDate),
    expiresAt: textValue(item.expiresAt),
    status: textValue(item.status),
    reasonCode: textValue(item.reasonCode),
    reasonText: textValue(item.reasonText),
  };
}

function mapOrder(item: Record<string, unknown>): ReservationOrder {
  return {
    id: textValue(item.id),
    orderNo: textValue(item.orderNo),
    customerName: textValue(item.customerName),
    customerCode: textValue(item.customerCode),
    dueDate: textValue(item.dueDate).slice(0, 10),
    requestedQty: qtyValue(item.requestedQty),
    requestedQtyUom: textValue(item.requestedQtyUomCode) || textValue(item.requestedQtyUom),
    qualifiedQty: qtyValue(item.qualifiedQty),
    storageTankId: textValue(item.storageTankId),
    storageTankCode: textValue(item.storageTankCode),
  };
}

function mapEvent(item: Record<string, unknown>, index: number): ReservationEvent {
  const candidates = Array.isArray(item.candidates)
    ? item.candidates
    : Array.isArray(asRecord(item.inputs)?.candidates)
      ? (asRecord(item.inputs)?.candidates as unknown[])
      : [];
  return {
    id: textValue(item.id) || `event-${index + 1}`,
    seq: textValue(item.seq) || String(item.seq ?? index + 1),
    eventType: textValue(item.eventType),
    reasonText: textValue(item.reasonText) || textValue(item.reasonCode),
    occurredAt: textValue(item.occurredAt),
    candidates: candidates
      .map((entry) => asRecord(entry))
      .filter((entry): entry is Record<string, unknown> => Boolean(entry)),
  };
}

function qtyValue(value: unknown) {
  if (value == null || value === "") return "";
  return textValue(value) || String(value);
}

function mapPosition(item: Record<string, unknown>, index: number): TerminalStockPosition {
  const terminalId = textValue(item.terminalId);
  const materialCode = textValue(item.materialCode);
  const availabilityDate = textValue(item.availabilityDate);
  return {
    id: [terminalId, materialCode, availabilityDate].filter(Boolean).join("-") || `position-${index + 1}`,
    terminalId,
    terminalCode: textValue(item.terminalCode),
    terminalName: textValue(item.terminalName),
    materialId: textValue(item.materialId),
    materialCode,
    availabilityDate: textValue(item.availabilityDate),
    declaredQty: qtyValue(item.declaredQty),
    committedQty: qtyValue(item.committedQty),
    availableQty: qtyValue(item.availableQty),
    uomCode: textValue(item.uomCode),
  };
}

export async function listReservations(token: string, page = 1, pageSize = 100) {
  const parsed = await requestMdm(
    token,
    `${BASE}?page=${page}&pageSize=${pageSize}`,
    { method: "GET" },
    "Unable to load reservations.",
    "Reservation API is unreachable.",
  );
  const root = asRecord(parsed) ?? {};
  return {
    items: listItems(parsed).map(mapReservation).filter((item) => item.id),
    total: Number(root.total ?? 0),
  };
}

export async function getReservation(token: string, id: string) {
  const parsed = await requestMdm(
    token,
    `${BASE}/${encodeURIComponent(id)}`,
    { method: "GET" },
    "Unable to load reservation.",
    "Reservation API is unreachable.",
  );
  const item = oneItem(parsed) ?? asRecord(parsed);
  if (!item?.id) throw new Error("Reservation was not found.");
  return mapReservation(item);
}

export async function getReservationOrder(token: string, id: string) {
  const parsed = await requestMdm(
    token,
    `${apiUrl("v1/ops/orders")}/${encodeURIComponent(id)}`,
    { method: "GET" },
    "Unable to load order.",
    "Order API is unreachable.",
  );
  const item = oneItem(parsed) ?? asRecord(parsed);
  if (!item?.id) throw new Error("Order was not found.");
  return mapOrder(item);
}

export async function listReservationEvents(token: string, id: string) {
  const parsed = await requestMdm(
    token,
    `${BASE}/${encodeURIComponent(id)}/events`,
    { method: "GET" },
    "Unable to load reservation events.",
    "Reservation API is unreachable.",
  );
  const root = asRecord(parsed);
  const rows = Array.isArray(root?.events) ? root.events : listItems(parsed);
  return rows
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map(mapEvent);
}

export async function listReservationReasonCodes(token: string, appliesTo?: string) {
  const query = appliesTo ? `?appliesTo=${encodeURIComponent(appliesTo)}` : "";
  const parsed = await requestMdm(
    token,
    `${BASE}/reason-codes${query}`,
    { method: "GET" },
    "Unable to load reason codes.",
    "Reservation API is unreachable.",
  );
  return listItems(parsed)
    .map((item) => ({
      code: textValue(item.code),
      label: textValue(item.label) || textValue(item.code),
      appliesTo: textValue(item.appliesTo),
    }))
    .filter((item) => item.code);
}

export async function listStockDeclarations(token: string, terminalId?: string, materialId?: string) {
  const params = new URLSearchParams();
  if (terminalId) params.set("terminalId", terminalId);
  if (materialId) params.set("materialId", materialId);
  const query = params.toString() ? `?${params.toString()}` : "";
  const parsed = await requestMdm(
    token,
    `${apiUrl("v1/ops/terminal-stock/declarations")}${query}`,
    { method: "GET" },
    "Unable to load declarations.",
    "Reservation API is unreachable.",
  );
  return listItems(parsed).map((item) => ({
    id: textValue(item.id),
    revisionNo: qtyValue(item.revisionNo),
    isCurrent: item.isCurrent === true || textValue(item.isCurrent) === "true" || textValue(item.isCurrent) === "Yes",
    terminalCode: textValue(item.terminalCode),
    materialCode: textValue(item.materialCode),
    availabilityDate: textValue(item.availabilityDate),
    declaredQty: qtyValue(item.declaredQty),
    uomCode: textValue(item.uomCode),
  }));
}

export async function listTerminalStock(token: string) {
  const parsed = await requestMdm(
    token,
    STOCK_BASE,
    { method: "GET" },
    "Unable to load terminal stock.",
    "Reservation API is unreachable.",
  );
  return listItems(parsed).map(mapPosition);
}
