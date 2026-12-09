import type { TelemetryRecord } from "@/app/ui/modules/masters/telemetry-data";
import { apiUrl } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import { rethrowSessionError, withFreshAuthorization } from "@/app/ui-services/ui-api-linkservice/session-token";

const TELEMETRY_URL = apiUrl("v1/mdm/telemetry");

const CHANGE_REASONS = ["Correction", "New record", "Regulatory update", "Commercial change"] as const;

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

function readMessage(root: Record<string, unknown>, fallback: string) {
  const error = asRecord(root.error);
  const message = textValue(error?.message) || textValue(root.message) || textValue(root.error);
  return message || fallback;
}

export function mapTelemetry(item: Record<string, unknown>): TelemetryRecord {
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    vendorId: textValue(item.vendorId),
    model: textValue(item.model),
    imei: textValue(item.imei),
    pairingState: textValue(item.pairingState) || "Unpaired",
    storageTankId: textValue(item.storageTankId),
    cadence: textValue(item.cadence) || "15m",
    health: textValue(item.health) || "Healthy",
    batteryPct: textValue(item.batteryPct),
    signal: textValue(item.signal),
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason) || "New record",
    changeNote: textValue(item.changeNote),
    status: textValue(item.status) || "DRAFT",
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
  };
}

function optionalInt(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) ? parsed : null;
}

function toApiBody(values: Omit<TelemetryRecord, "id">, versionNo?: number) {
  const reason = CHANGE_REASONS.includes(values.reason as (typeof CHANGE_REASONS)[number])
    ? values.reason
    : "New record";
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    vendorId: values.vendorId.trim() || null,
    model: values.model.trim(),
    imei: values.imei.trim(),
    pairingState: values.pairingState.trim() || "Unpaired",
    storageTankId: values.storageTankId.trim() || null,
    cadence: values.cadence.trim() || "15m",
    health: values.health.trim() || "Healthy",
    batteryPct: optionalInt(values.batteryPct),
    signal: values.signal.trim() || null,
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
    throw new Error("Unable to reach the telemetry service.");
  }

  const parsed: unknown = await response.json().catch(() => null);
  const root = asRecord(parsed) ?? {};
  if (!response.ok) {
    throw new Error(readMessage(root, fallbackError));
  }
  return parsed;
}

export async function listTelemetry(token: string): Promise<TelemetryRecord[]> {
  const parsed = await requestJson(
    token,
    `${TELEMETRY_URL}?page=1&pageSize=100&sort=code`,
    { method: "GET" },
    "Unable to load telemetry.",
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
    .map(mapTelemetry);
}

function uniqueTelemetryCode(base: string) {
  const prefix = (base.trim().toUpperCase() || "TEL").replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

function isConflictError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /already exists|conflict/i.test(message);
}

export async function getTelemetry(token: string, id: string): Promise<TelemetryRecord> {
  try {
    const parsed = await requestJson(
      token,
      `${TELEMETRY_URL}/${id}`,
      { method: "GET" },
      "Unable to load telemetry.",
    );
    const root = asRecord(parsed);
    const item = asRecord(root?.data) ?? asRecord(root?.item) ?? root;
    if (item && textValue(item.id)) return mapTelemetry(item);
  } catch {
    // Fall back to the list when GET-by-id is unavailable.
  }
  const found = (await listTelemetry(token)).find((item) => item.id === id);
  if (!found) throw new Error("Telemetry was not found.");
  return found;
}

function readCreatedId(parsed: unknown) {
  const root = asRecord(parsed);
  const nested = asRecord(root?.data);
  return textValue(root?.id) || textValue(nested?.id);
}

export async function createTelemetry(token: string, values: Omit<TelemetryRecord, "id">) {
  const payload = { ...values, externalId: values.externalId.trim() };
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const body = toApiBody({
      ...payload,
      code: attempt === 0 ? payload.code : uniqueTelemetryCode(payload.code),
      imei: attempt === 0 ? payload.imei : `${payload.imei}${attempt}`,
      externalId: attempt === 0 ? payload.externalId : "",
    });
    try {
      const parsed = await requestJson(
        token,
        TELEMETRY_URL,
        { method: "POST", body: JSON.stringify(body) },
        "Unable to create telemetry.",
      );
      return readCreatedId(parsed);
    } catch (error) {
      lastError = error;
      if (!isConflictError(error)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Unable to create telemetry.");
}

export async function submitTelemetry(token: string, id: string, reason: string) {
  await requestJson(
    token,
    `${TELEMETRY_URL}/${id}/submit`,
    { method: "POST", body: JSON.stringify({ reason: reason.trim() || "New record" }) },
    "Unable to submit telemetry.",
  );
}

export async function submitTelemetryIfDraft(token: string, id: string, reason: string) {
  try {
    await submitTelemetry(token, id, reason);
  } catch (error) {
    if (!isConflictError(error)) throw error;
  }
}

export async function updateTelemetry(token: string, id: string, values: Omit<TelemetryRecord, "id">) {
  const versionNo = Number(values.versionNo);
  await requestJson(
    token,
    `${TELEMETRY_URL}/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify(toApiBody(values, Number.isInteger(versionNo) ? versionNo : 1)),
    },
    "Unable to update telemetry.",
  );
}
