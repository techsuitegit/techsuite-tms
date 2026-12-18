import type { ShippingPointRecord } from "@/app/ui/modules/masters/shipping-point-data";
import { apiUrl } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import { rethrowSessionError, withFreshAuthorization } from "@/app/ui-services/ui-api-linkservice/session-token";

const SHIPPING_POINTS_URL = apiUrl("v1/mdm/shipping-points");

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function textValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.map((item) => String(item)).join(", ");
  return String(value);
}

function dateValue(value: unknown): string {
  const text = textValue(value);
  return text.length >= 10 ? text.slice(0, 10) : text;
}

function readMessage(root: Record<string, unknown>, fallback: string) {
  const error = asRecord(root.error);
  const message = textValue(error?.message) || textValue(root.message) || textValue(root.error);
  return message || fallback;
}

function optionalNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function productsFromForm(value: string): string[] | null {
  const items = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length ? items : null;
}

export function mapShippingPoint(item: Record<string, unknown>): ShippingPointRecord {
  const phone = textValue(item.phone);
  const dispatcher = textValue(item.leadDispatcher);
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    divisionId: textValue(item.divisionId),
    divisionName:
      textValue(item.divisionName) ||
      textValue(item.divisionCode) ||
      textValue(item.divisionId),
    type: textValue(item.type),
    address: textValue(item.address),
    latitude: textValue(item.latitude),
    longitude: textValue(item.longitude),
    geofenceRadiusM: textValue(item.geofenceRadiusM),
    openingHours: textValue(item.openingHours),
    loadingBays: textValue(item.loadingBays),
    loadingRateLpm: textValue(item.loadingRateLpm),
    midShiftReload: item.midShiftReload === true || textValue(item.midShiftReload) === "Yes" ? "Yes" : "No",
    productStocked: Array.isArray(item.productsStocked)
      ? item.productsStocked.map((entry) => String(entry)).join(", ")
      : textValue(item.productsStocked ?? item.productStocked),
    leadDispatcherPhone: phone || dispatcher,
    hasmatClass: textValue(item.hazmatClass ?? item.hasmatClass),
    permitNo: textValue(item.permitNo),
    permitExpiry: dateValue(item.permitExpiry),
    erpRef: textValue(item.erpRef),
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason),
    changeNote: textValue(item.changeNote),
    status: textValue(item.status) || "DRAFT",
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
  };
}

function optionalInt(value: string): number | null {
  const parsed = optionalNumber(value);
  if (parsed == null) return null;
  return Number.isInteger(parsed) ? parsed : Math.trunc(parsed);
}

function toApiBody(values: Omit<ShippingPointRecord, "id">, versionNo?: number) {
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    divisionId: values.divisionId.trim(),
    type: values.type.trim(),
    address: (values.address || values.name).trim(),
    latitude: Number(values.latitude),
    longitude: Number(values.longitude),
    geofenceRadiusM: optionalInt(values.geofenceRadiusM),
    openingHours: values.openingHours.trim() || null,
    loadingBays: optionalInt(values.loadingBays),
    loadingRateLpm: optionalNumber(values.loadingRateLpm),
    midShiftReload: values.midShiftReload === "Yes",
    productsStocked: productsFromForm(values.productStocked),
    phone: values.leadDispatcherPhone.trim() || null,
    hazmatClass: values.hasmatClass.trim() || null,
    permitNo: values.permitNo.trim() || null,
    permitExpiry: values.permitExpiry.trim() || null,
    erpRef: values.erpRef.trim() || null,
    validFrom: values.validFrom,
    validTo: values.validTo.trim() || null,
    reason: values.reason.trim() || "New record",
    changeNote: values.changeNote.trim() || null,
    externalId: values.externalId.trim() || null,
  };
  if (typeof versionNo === "number") body.versionNo = versionNo;
  return Object.fromEntries(Object.entries(body).filter(([, value]) => value !== null));
}

async function requestJson(
  token: string,
  url: string,
  init: RequestInit,
  fallbackError: string,
): Promise<unknown> {
  let response: Response;
  try {
    response = await withFreshAuthorization(token, (authorization) =>
      fetch(url, {
        ...init,
        cache: "no-store",
        headers: {
          Accept: "application/json",
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...init.headers,
          Authorization: authorization,
        },
      }),
    );
  } catch (error) {
    rethrowSessionError(error);
    throw new Error("Unable to reach the shipping point service.");
  }

  const parsed: unknown = await response.json().catch(() => null);
  const root = asRecord(parsed) ?? {};
  if (!response.ok) {
    throw new Error(readMessage(root, fallbackError));
  }
  return parsed;
}

export async function listShippingPoints(token: string): Promise<ShippingPointRecord[]> {
  const parsed = await requestJson(
    token,
    `${SHIPPING_POINTS_URL}?page=1&pageSize=100&sort=code`,
    { method: "GET" },
    "Unable to load shipping points.",
  );
  const root = asRecord(parsed);
  const nested = asRecord(root?.data);
  const items = Array.isArray(parsed)
    ? parsed
    : Array.isArray(root?.items)
      ? root.items
      : Array.isArray(nested?.items)
        ? nested.items
        : Array.isArray(root?.data)
          ? root.data
          : [];
  return items
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map(mapShippingPoint);
}

function uniqueShippingPointCode(base: string) {
  const prefix = (base.trim().toUpperCase() || "SP").replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  return `${prefix}-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 36).toString(36).toUpperCase()}`;
}

function isConflictError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /already exists|conflict|only draft/i.test(message);
}

export async function getShippingPoint(token: string, id: string): Promise<ShippingPointRecord> {
  try {
    const parsed = await requestJson(
      token,
      `${SHIPPING_POINTS_URL}/${id}`,
      { method: "GET" },
      "Unable to load shipping point.",
    );
    const root = asRecord(parsed);
    const item = asRecord(root?.data) ?? asRecord(root?.item) ?? root;
    if (item && textValue(item.id)) return mapShippingPoint(item);
  } catch {
    // Fall back to the list when GET-by-id is unavailable.
  }
  const found = (await listShippingPoints(token)).find((item) => item.id === id);
  if (!found) throw new Error("Shipping point was not found.");
  return found;
}

function readCreatedId(parsed: unknown) {
  const root = asRecord(parsed);
  const nested = asRecord(root?.data);
  return textValue(root?.id) || textValue(nested?.id);
}

export async function createShippingPoint(token: string, values: Omit<ShippingPointRecord, "id">) {
  const payload = { ...values, externalId: values.externalId.trim() };
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const body = toApiBody({
      ...payload,
      code: attempt === 0 ? payload.code : uniqueShippingPointCode(payload.code),
      externalId: attempt === 0 ? payload.externalId : "",
    });
    try {
      const parsed = await requestJson(
        token,
        SHIPPING_POINTS_URL,
        { method: "POST", body: JSON.stringify(body) },
        "Unable to create shipping point.",
      );
      return readCreatedId(parsed);
    } catch (error) {
      lastError = error;
      if (!isConflictError(error)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Unable to create shipping point.");
}

export async function submitShippingPoint(token: string, id: string, reason: string) {
  await requestJson(
    token,
    `${SHIPPING_POINTS_URL}/${id}/submit`,
    { method: "POST", body: JSON.stringify({ reason: reason.trim() || "New record" }) },
    "Unable to submit shipping point.",
  );
}

export async function submitShippingPointIfDraft(token: string, id: string, reason: string) {
  try {
    await submitShippingPoint(token, id, reason);
  } catch (error) {
    if (!isConflictError(error)) throw error;
  }
}

export async function approveShippingPoint(token: string, id: string, note: string) {
  await requestJson(
    token,
    `${SHIPPING_POINTS_URL}/${id}/approve`,
    { method: "POST", body: JSON.stringify({ note: note.trim() || "Approved" }) },
    "Unable to approve shipping point.",
  );
}

export async function rejectShippingPoint(token: string, id: string, note: string) {
  await requestJson(
    token,
    `${SHIPPING_POINTS_URL}/${id}/reject`,
    { method: "POST", body: JSON.stringify({ note: note.trim() || "Rejected" }) },
    "Unable to reject shipping point.",
  );
}

export async function updateShippingPoint(
  token: string,
  id: string,
  values: Omit<ShippingPointRecord, "id">,
) {
  const versionNo = Number(values.versionNo);
  await requestJson(
    token,
    `${SHIPPING_POINTS_URL}/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify(toApiBody(values, Number.isInteger(versionNo) ? versionNo : 1)),
    },
    "Unable to update shipping point.",
  );
}
