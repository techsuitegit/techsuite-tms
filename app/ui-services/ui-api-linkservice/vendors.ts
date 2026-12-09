import type { VendorRecord } from "@/app/ui/modules/masters/vendor-data";
import { apiUrl } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import { rethrowSessionError, withFreshAuthorization } from "@/app/ui-services/ui-api-linkservice/session-token";

const VENDORS_URL = apiUrl("v1/mdm/vendors");

const VENDOR_TYPES = ["SUPPLIER", "CARRIER", "DEVICE"] as const;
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

export function mapVendor(item: Record<string, unknown>): VendorRecord {
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    type: textValue(item.type) || "SUPPLIER",
    active: item.active === true || textValue(item.active) === "Yes" ? "Yes" : "No",
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason) || "New record",
    changeNote: textValue(item.changeNote),
    status: textValue(item.status) || "PUBLISHED",
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
  };
}

function toSapBody(values: Omit<VendorRecord, "id">) {
  const type = VENDOR_TYPES.includes(values.type as (typeof VENDOR_TYPES)[number])
    ? values.type
    : "SUPPLIER";
  const reason = CHANGE_REASONS.includes(values.reason as (typeof CHANGE_REASONS)[number])
    ? values.reason
    : "New record";
  const body: Record<string, unknown> = {
    externalId: values.externalId.trim(),
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    type,
    active: values.active === "Yes",
    validFrom: values.validFrom.trim() || null,
    validTo: values.validTo.trim() || null,
    reason,
    changeNote: values.changeNote.trim() || null,
  };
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
    throw new Error("Unable to reach the vendor service.");
  }

  const parsed: unknown = await response.json().catch(() => null);
  const root = asRecord(parsed) ?? {};
  if (!response.ok) {
    throw new Error(readMessage(root, fallbackError));
  }
  return parsed;
}

export async function listVendors(token: string, type?: string): Promise<VendorRecord[]> {
  const typeQuery = type ? `&type=${encodeURIComponent(type)}` : "";
  const parsed = await requestJson(
    token,
    `${VENDORS_URL}?page=1&pageSize=100&sort=code${typeQuery}`,
    { method: "GET" },
    "Unable to load vendors.",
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
    .map(mapVendor);
}

export async function getVendor(token: string, id: string): Promise<VendorRecord> {
  try {
    const parsed = await requestJson(
      token,
      `${VENDORS_URL}/${id}`,
      { method: "GET" },
      "Unable to load vendor.",
    );
    const root = asRecord(parsed);
    const item = asRecord(root?.data) ?? asRecord(root?.item) ?? root;
    if (item && textValue(item.id)) return mapVendor(item);
  } catch {
    // Fall back to the list when GET-by-id is unavailable.
  }
  const found = (await listVendors(token)).find((item) => item.id === id);
  if (!found) throw new Error("Vendor was not found.");
  return found;
}

export async function patchVendor(token: string, id: string, values: Omit<VendorRecord, "id">) {
  if (!id.trim()) throw new Error("Vendor id is required.");
  await requestJson(
    token,
    `${VENDORS_URL}/${id}`,
    { method: "PATCH", body: JSON.stringify(toSapBody({ ...values, reason: values.reason || "Correction" })) },
    "Unable to update vendor.",
  );
}

export async function sapUpsertVendor(token: string, values: Omit<VendorRecord, "id">) {
  if (!values.externalId.trim()) {
    throw new Error("externalId is required (SAP key).");
  }
  if (!values.code.trim() || !values.name.trim()) {
    throw new Error("code and name are required.");
  }
  await requestJson(
    token,
    `${VENDORS_URL}/sap-upsert`,
    { method: "POST", body: JSON.stringify(toSapBody(values)) },
    "Unable to save vendor.",
  );
}
