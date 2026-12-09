import {
  apiUrl,
  asRecord,
  changeReason,
  dateValue,
  listItems,
  MdmClientError,
  oneItem,
  readCreatedId,
  requestMdm,
  textValue,
} from "@/app/ui-services/ui-api-linkservice/mdm-http";
import { rethrowSessionError, withFreshAuthorization } from "@/app/ui-services/ui-api-linkservice/session-token";

const ZONES_URL = apiUrl("v1/mdm/zones");
const ZONE_LOOKUPS_URL = apiUrl("v1/mdm/lookups/zones");
const CODE_RE = /^[A-Z0-9][A-Z0-9._\-/]{0,39}$/;

export const ZONE_STATUSES = ["DRAFT", "PENDING", "PUBLISHED", "REJECTED", "ARCHIVED"] as const;
export const ZONE_REASONS = ["Correction", "New record", "Regulatory update", "Commercial change"] as const;

export type ZoneRecord = {
  id: string;
  code: string;
  name: string;
  description: string;
  validFrom: string;
  validTo: string;
  reason: string;
  changeNote: string;
  status: string;
  versionNo: string;
  externalId: string;
  updatedAt: string;
};

export const EMPTY_ZONE: Omit<ZoneRecord, "id"> = {
  code: "",
  name: "",
  description: "",
  validFrom: new Date().toISOString().slice(0, 10),
  validTo: "",
  reason: "New record",
  changeNote: "",
  status: "DRAFT",
  versionNo: "1",
  externalId: "",
  updatedAt: "",
};

export function mapZone(item: Record<string, unknown>): ZoneRecord {
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    description: textValue(item.description),
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason) || "New record",
    changeNote: textValue(item.changeNote),
    status: textValue(item.status) || "DRAFT",
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
    updatedAt: dateValue(item.updatedAt) || textValue(item.updatedAt),
  };
}

export function validateZoneForm(values: Omit<ZoneRecord, "id">) {
  const errors: Partial<Record<keyof Omit<ZoneRecord, "id">, string>> = {};
  const code = values.code.trim().toUpperCase();
  if (!code) errors.code = "Zone Code is required.";
  else if (!CODE_RE.test(code)) errors.code = "Zone Code must be 1-40 uppercase letters, digits, or . _ - /.";
  if (!values.name.trim()) errors.name = "Zone Name is required.";
  if (!values.validFrom.trim()) errors.validFrom = "Valid From is required.";
  if (values.validFrom && values.validTo && values.validTo < values.validFrom) {
    errors.validTo = "Valid To must be on or after Valid From.";
  }
  if (!values.reason.trim()) errors.reason = "Reason for Change is required.";
  if (!values.status.trim()) errors.status = "Status is required.";
  if (!values.versionNo.trim()) errors.versionNo = "Version No. is required.";
  return errors;
}

function toBody(values: Omit<ZoneRecord, "id">, versionNo?: number) {
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    description: values.description.trim() || null,
    validFrom: values.validFrom.trim(),
    validTo: values.validTo.trim() || null,
    reason: changeReason(values.reason),
    changeNote: values.changeNote.trim() || null,
    externalId: values.externalId.trim() || null,
  };
  if (versionNo) body.versionNo = versionNo;
  return body;
}

export async function listZones(
  token: string,
  filters: { q?: string; status?: string } = {},
): Promise<ZoneRecord[]> {
  const url = new URL(ZONES_URL);
  url.searchParams.set("page", "1");
  url.searchParams.set("pageSize", "100");
  url.searchParams.set("sort", "updatedAt");
  if (filters.q?.trim()) url.searchParams.set("q", filters.q.trim());
  if (filters.status?.trim()) url.searchParams.set("status", filters.status.trim());
  const parsed = await requestMdm(
    token,
    url.toString(),
    { method: "GET" },
    "Unable to load zones.",
    "Unable to reach the zone service.",
  );
  return listItems(parsed).map(mapZone).filter((item) => item.id);
}

export async function listPublishedZones(token: string): Promise<ZoneRecord[]> {
  const parsed = await requestMdm(
    token,
    ZONE_LOOKUPS_URL,
    { method: "GET" },
    "Unable to load published zones.",
    "Unable to reach the zone service.",
  );
  const items = Array.isArray(parsed) ? parsed : listItems(parsed);
  return items
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map(mapZone)
    .filter((item) => item.id);
}

export async function getZone(token: string, id: string): Promise<ZoneRecord> {
  const parsed = await requestMdm(
    token,
    `${ZONES_URL}/${encodeURIComponent(id)}`,
    { method: "GET" },
    "Unable to load this zone.",
    "Unable to reach the zone service.",
  );
  const item = oneItem(parsed);
  if (!item) throw new Error("Zone was not found.");
  const record = mapZone(item);
  if (!record.id) throw new Error("Zone was not found.");
  return record;
}

export async function createZone(token: string, values: Omit<ZoneRecord, "id">) {
  const parsed = await requestMdm(
    token,
    ZONES_URL,
    { method: "POST", body: JSON.stringify(toBody(values)) },
    "Unable to create the zone.",
    "Unable to reach the zone service.",
  );
  return readCreatedId(parsed);
}

export async function updateZone(token: string, id: string, values: Omit<ZoneRecord, "id">) {
  const versionNo = Number(values.versionNo);
  await requestMdm(
    token,
    `${ZONES_URL}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(toBody(values, Number.isInteger(versionNo) && versionNo > 0 ? versionNo : 1)),
    },
    "Unable to update the zone.",
    "Unable to reach the zone service.",
  );
}

export async function submitZone(token: string, id: string, reason: string) {
  await requestMdm(
    token,
    `${ZONES_URL}/${encodeURIComponent(id)}/submit`,
    { method: "POST", body: JSON.stringify({ reason }) },
    "Unable to submit the zone.",
    "Unable to reach the zone service.",
  );
}

export async function exportZonesCsv(token: string) {
  let response: Response;
  try {
    response = await withFreshAuthorization(token, (authorization) =>
      fetch(`${ZONES_URL}/export`, {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "text/csv", Authorization: authorization },
      }),
    );
  } catch (error) {
    rethrowSessionError(error);
    throw new Error("Unable to reach the zone service.");
  }
  if (!response.ok) {
    const parsed: unknown = await response.json().catch(() => null);
    const root = asRecord(parsed) ?? {};
    throw new MdmClientError(textValue(root.message) || "Unable to export zones.", response.status, textValue(root.code) || undefined);
  }
  return response.blob();
}

export async function importZonesCsv(token: string, csv: string) {
  await requestMdm(
    token,
    `${ZONES_URL}/import`,
    { method: "POST", body: csv, headers: { "Content-Type": "text/csv" } },
    "Unable to import zones.",
    "Unable to reach the zone service.",
  );
}

export function isForbiddenError(error: unknown) {
  return error instanceof MdmClientError && error.status === 403;
}

export function isStaleVersionError(error: unknown) {
  return error instanceof MdmClientError && (error.code === "STALE_VERSION" || /record changed by another user/i.test(error.message));
}
