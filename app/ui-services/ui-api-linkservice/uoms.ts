import type { UomRecord } from "@/app/ui/modules/masters/uom-data";
import { apiUrl } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import { rethrowSessionError, withFreshAuthorization } from "@/app/ui-services/ui-api-linkservice/session-token";

const UOMS_URL = apiUrl("v1/mdm/uom");

const CHANGE_REASONS = ["Correction", "New record", "Regulatory update", "Commercial change"] as const;
const UOM_ROUNDINGS = ["HALF_UP", "DOWN", "COMMERCIAL"] as const;
const UOM_DIMENSIONS = ["VOLUME", "MASS", "COUNT", "TIME"] as const;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function textValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function dateValue(value: unknown): string {
  const text = textValue(value);
  return text.length >= 10 ? text.slice(0, 10) : text;
}

function yesNo(value: unknown): "Yes" | "No" {
  return value === true || textValue(value) === "Yes" ? "Yes" : "No";
}

function uiStatus(value: unknown): UomRecord["status"] {
  const status = textValue(value);
  return status === "PUBLISHED" || status === "Active" ? "Active" : "Inactive";
}

function readMessage(root: Record<string, unknown>, fallback: string) {
  const error = asRecord(root.error);
  const message = textValue(error?.message) || textValue(root.message) || textValue(root.error);
  return message || fallback;
}

export function mapUom(item: Record<string, unknown>): UomRecord {
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    isBase: yesNo(item.isBase),
    factorToBase: textValue(item.factorToBase),
    decimalPlaces: textValue(item.decimalPlaces),
    rounding: textValue(item.rounding) || "HALF_UP",
    dimensions: textValue(item.dimension ?? item.dimensions),
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason) || "New record",
    changeNote: textValue(item.changeNote),
    status: uiStatus(item.status),
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
  };
}

function requiredNumber(value: string, fallback: number) {
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

function requiredInt(value: string, fallback: number) {
  const parsed = Number(value.trim());
  return Number.isInteger(parsed) ? parsed : fallback;
}

function toApiBody(values: Omit<UomRecord, "id">, versionNo?: number) {
  const reason = CHANGE_REASONS.includes(values.reason as (typeof CHANGE_REASONS)[number])
    ? values.reason
    : "New record";
  const rounding = UOM_ROUNDINGS.includes(values.rounding as (typeof UOM_ROUNDINGS)[number])
    ? values.rounding
    : "HALF_UP";
  const dimension = UOM_DIMENSIONS.includes(values.dimensions as (typeof UOM_DIMENSIONS)[number])
    ? values.dimensions
    : null;
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    isBase: values.isBase === "Yes",
    factorToBase: requiredNumber(values.factorToBase, 1),
    decimalPlaces: requiredInt(values.decimalPlaces, 0),
    rounding,
    dimension,
    validFrom: values.validFrom,
    validTo: values.validTo.trim() || null,
    reason,
    changeNote: values.changeNote.trim() || null,
    externalId: values.externalId.trim() || null,
  };
  if (typeof versionNo === "number") body.versionNo = versionNo;
  return Object.fromEntries(Object.entries(body).filter(([, value]) => value !== null && value !== ""));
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
    throw new Error("Unable to reach the UOM service.");
  }

  const parsed: unknown = await response.json().catch(() => null);
  const root = asRecord(parsed) ?? {};
  if (!response.ok) {
    throw new Error(readMessage(root, fallbackError));
  }
  return parsed;
}

export async function listUoms(token: string): Promise<UomRecord[]> {
  const parsed = await requestJson(
    token,
    `${UOMS_URL}?page=1&pageSize=100&sort=code`,
    { method: "GET" },
    "Unable to load UOM.",
  );
  const root = asRecord(parsed);
  const items = Array.isArray(parsed)
    ? parsed
    : Array.isArray(root?.items)
      ? root.items
      : Array.isArray(root?.data)
        ? root.data
        : [];
  return items
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map(mapUom);
}

export async function getUom(token: string, id: string): Promise<UomRecord> {
  try {
    const parsed = await requestJson(token, `${UOMS_URL}/${id}`, { method: "GET" }, "Unable to load UOM.");
    const root = asRecord(parsed);
    const item = asRecord(root?.data) ?? asRecord(root?.item) ?? root;
    if (item && textValue(item.id)) return mapUom(item);
  } catch {
    // Fall back to the list when GET-by-id is unavailable.
  }
  const found = (await listUoms(token)).find((item) => item.id === id);
  if (!found) throw new Error("UOM was not found.");
  return found;
}

function readCreatedId(parsed: unknown) {
  const root = asRecord(parsed);
  const nested = asRecord(root?.data);
  return textValue(root?.id) || textValue(nested?.id);
}

function uniqueUomCode(base: string) {
  const prefix = (base.trim().toUpperCase() || "UOM").replace(/[^A-Z0-9]/g, "").slice(0, 6);
  return `${prefix}${Date.now().toString(36).toUpperCase()}`.replace(/[^A-Z0-9]/g, "").slice(0, 10);
}

function isConflictError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /already exists|conflict/i.test(message);
}

export async function createUom(token: string, values: Omit<UomRecord, "id">) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const body = toApiBody({
      ...values,
      code: attempt === 0 ? values.code : uniqueUomCode(values.code),
      externalId: attempt === 0 ? values.externalId : "",
    });
    try {
      const parsed = await requestJson(
        token,
        UOMS_URL,
        { method: "POST", body: JSON.stringify(body) },
        "Unable to create UOM.",
      );
      return readCreatedId(parsed);
    } catch (error) {
      lastError = error;
      if (!isConflictError(error)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Unable to create UOM.");
}

export async function updateUom(token: string, id: string, values: Omit<UomRecord, "id">) {
  const versionNo = Number(values.versionNo);
  await requestJson(
    token,
    `${UOMS_URL}/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify(toApiBody(values, Number.isInteger(versionNo) ? versionNo : 1)),
    },
    "Unable to update UOM.",
  );
}
