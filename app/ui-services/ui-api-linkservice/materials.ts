import type { MaterialRecord } from "@/app/ui/modules/masters/material-data";
import { apiUrl } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import { rethrowSessionError, withFreshAuthorization } from "@/app/ui-services/ui-api-linkservice/session-token";

const MATERIALS_URL = apiUrl("v1/mdm/materials");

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

function yesNo(value: unknown): "Yes" | "No" {
  return value === true || textValue(value) === "Yes" ? "Yes" : "No";
}

function uiStatus(value: unknown): MaterialRecord["status"] {
  const status = textValue(value);
  return status === "PUBLISHED" || status === "Active" ? "Active" : "Inactive";
}

function readMessage(root: Record<string, unknown>, fallback: string) {
  const error = asRecord(root.error);
  const message = textValue(error?.message) || textValue(root.message) || textValue(root.error);
  return message || fallback;
}

export function mapMaterial(item: Record<string, unknown>): MaterialRecord {
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    industryDesc: textValue(item.industryDesc),
    materialGroup: textValue(item.materialGroup),
    itemCategoryGroup: textValue(item.itemCategoryGroup) || "NORM",
    authGroup: textValue(item.authGroup),
    crossPlant: yesNo(item.crossPlant),
    longText: textValue(item.longText),
    dgProfile: textValue(item.dgProfile),
    dgPackStatus: textValue(item.dgPackStatus) || "Not applicable",
    packagingCode: textValue(item.packagingCode),
    envRelevant: yesNo(item.envRelevant),
    inBulkLiquid: yesNo(item.inBulkLiquid),
    highlyViscous: yesNo(item.highlyViscous),
    unNumber: textValue(item.unNumber),
    baseUomId: textValue(item.baseUomId),
    altUomId: textValue(item.altUomId),
    altFactor: textValue(item.altFactor),
    grossWeight: textValue(item.grossWeight),
    netWeight: textValue(item.netWeight),
    volume: textValue(item.volume),
    volumeUomId: textValue(item.volumeUomId),
    dimensions: textValue(item.dimensions),
    ean: textValue(item.ean),
    eanCategory: textValue(item.eanCategory),
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason) || "New record",
    changeNote: textValue(item.changeNote),
    status: uiStatus(item.status),
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
  };
}

function optionalNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function toApiBody(values: Omit<MaterialRecord, "id">, versionNo?: number) {
  const reason = CHANGE_REASONS.includes(values.reason as (typeof CHANGE_REASONS)[number])
    ? values.reason
    : "New record";
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    industryDesc: values.industryDesc.trim() || null,
    materialGroup: values.materialGroup.trim() || null,
    itemCategoryGroup: values.itemCategoryGroup.trim() || "NORM",
    authGroup: values.authGroup.trim() || null,
    crossPlant: values.crossPlant === "Yes",
    longText: values.longText.trim() || null,
    dgProfile: values.dgProfile.trim() || null,
    dgPackStatus: values.dgPackStatus.trim() || "Not applicable",
    packagingCode: values.packagingCode.trim() || null,
    envRelevant: values.envRelevant === "Yes",
    inBulkLiquid: values.inBulkLiquid === "Yes",
    highlyViscous: values.highlyViscous === "Yes",
    unNumber: values.unNumber.trim() || null,
    baseUomId: values.baseUomId.trim() || null,
    altUomId: values.altUomId.trim() || null,
    altFactor: optionalNumber(values.altFactor),
    grossWeight: optionalNumber(values.grossWeight),
    netWeight: optionalNumber(values.netWeight),
    volume: optionalNumber(values.volume),
    volumeUomId: values.volumeUomId.trim() || null,
    dimensions: values.dimensions.trim() || null,
    ean: values.ean.trim() || null,
    eanCategory: values.eanCategory.trim() || null,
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
    throw new Error("Unable to reach the material service.");
  }

  const parsed: unknown = await response.json().catch(() => null);
  const root = asRecord(parsed) ?? {};
  if (!response.ok) {
    throw new Error(readMessage(root, fallbackError));
  }
  return parsed;
}

export async function listMaterials(token: string): Promise<MaterialRecord[]> {
  const parsed = await requestJson(
    token,
    `${MATERIALS_URL}?page=1&pageSize=100&sort=code`,
    { method: "GET" },
    "Unable to load materials.",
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
    .map(mapMaterial);
}

export async function getMaterial(token: string, id: string): Promise<MaterialRecord> {
  try {
    const parsed = await requestJson(
      token,
      `${MATERIALS_URL}/${id}`,
      { method: "GET" },
      "Unable to load material.",
    );
    const root = asRecord(parsed);
    const item = asRecord(root?.data) ?? asRecord(root?.item) ?? root;
    if (item && textValue(item.id)) return mapMaterial(item);
  } catch {
    // Fall back to the list when GET-by-id is unavailable.
  }
  const found = (await listMaterials(token)).find((item) => item.id === id);
  if (!found) throw new Error("Material was not found.");
  return found;
}

function readCreatedId(parsed: unknown) {
  const root = asRecord(parsed);
  const nested = asRecord(root?.data);
  return textValue(root?.id) || textValue(nested?.id);
}

function uniqueMaterialCode(base: string) {
  const prefix = (base.trim().toUpperCase() || "MAT").replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

function isConflictError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /already exists|conflict/i.test(message);
}

export async function createMaterial(token: string, values: Omit<MaterialRecord, "id">) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const body = toApiBody({
      ...values,
      code: attempt === 0 ? values.code : uniqueMaterialCode(values.code),
      externalId: attempt === 0 ? values.externalId : "",
    });
    try {
      const parsed = await requestJson(
        token,
        MATERIALS_URL,
        { method: "POST", body: JSON.stringify(body) },
        "Unable to create material.",
      );
      return readCreatedId(parsed);
    } catch (error) {
      lastError = error;
      if (!isConflictError(error)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Unable to create material.");
}

export async function updateMaterial(token: string, id: string, values: Omit<MaterialRecord, "id">) {
  const versionNo = Number(values.versionNo);
  await requestJson(
    token,
    `${MATERIALS_URL}/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify(toApiBody(values, Number.isInteger(versionNo) ? versionNo : 1)),
    },
    "Unable to update material.",
  );
}

export async function submitMaterial(token: string, id: string, reason: string) {
  await requestJson(
    token,
    `${MATERIALS_URL}/${id}/submit`,
    { method: "POST", body: JSON.stringify({ reason: reason.trim() || "New record" }) },
    "Unable to submit material.",
  );
}

export async function submitMaterialIfDraft(token: string, id: string, reason: string) {
  try {
    await submitMaterial(token, id, reason);
  } catch (error) {
    if (!isConflictError(error)) throw error;
  }
}
