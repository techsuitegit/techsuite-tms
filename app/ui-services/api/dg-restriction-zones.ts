import {
  asRecord,
  changeReason,
  dateValue,
  listItems,
  MdmClientError,
  oneItem,
  pickEnum,
  readCreatedId,
  requestMdm,
  textValue,
} from "@/app/ui-services/api/mdm-http";

const API = "http://localhost:3001";
const URL = `${API}/api/v1/mdm/dg-restriction-zones`;
const KINDS_URL = `${API}/api/v1/mdm/dg-restriction-kinds`;

export const DG_CLASSES = ["Class 2.1", "Class 3"] as const;
export const DG_GEOM_SOURCES = [
  "SURVEYED",
  "DIGITISED_FROM_NOTIFICATION",
  "VENDOR_SUPPLIED",
  "SKETCHED",
] as const;
export const DG_SOURCE_KINDS = [
  "STATUTE",
  "RULE",
  "NOTIFICATION",
  "STRUCTURAL_CERTIFICATE",
  "CLIENT_ADVICE",
  "ILLUSTRATIVE",
] as const;
export const DG_REASONS = ["Correction", "New record", "Regulatory update", "Commercial change"] as const;
export const DG_STATUSES = ["DRAFT", "PENDING", "PUBLISHED", "REJECTED", "ARCHIVED"] as const;
export const TUNNEL_CATEGORIES = ["B", "C", "D", "E"] as const;

export type DgRestrictionKind = {
  code: string;
  name: string;
  requiredParams: string[];
  paramTypes: Record<string, string>;
  vehicleAttribute: string | null;
  isTimeScoped: boolean;
  comparatorStatus: string;
};

/** Seed catalogue matching Part B `dg_restriction_kind`. Extensible via API or fixture. */
export const SEED_DG_KIND_CATALOGUE: DgRestrictionKind[] = [
  {
    code: "TIME",
    name: "Time window",
    requiredParams: [],
    paramTypes: {},
    vehicleAttribute: null,
    isTimeScoped: true,
    comparatorStatus: "IMPLEMENTED",
  },
  {
    code: "PROHIBIT",
    name: "Prohibit DG classes",
    requiredParams: [],
    paramTypes: {},
    vehicleAttribute: null,
    isTimeScoped: false,
    comparatorStatus: "IMPLEMENTED",
  },
  {
    code: "WEIGHT",
    name: "Gross weight limit",
    requiredParams: ["maxKg"],
    paramTypes: { maxKg: "integer" },
    vehicleAttribute: "gvw_kg",
    isTimeScoped: false,
    comparatorStatus: "IMPLEMENTED",
  },
  {
    code: "HEIGHT",
    name: "Height limit",
    requiredParams: ["maxM"],
    paramTypes: { maxM: "number" },
    vehicleAttribute: "height_m",
    isTimeScoped: false,
    comparatorStatus: "NOT_IMPLEMENTED",
  },
  {
    code: "TUNNEL",
    name: "Tunnel category",
    requiredParams: ["tunnelCategory"],
    paramTypes: { tunnelCategory: "string" },
    vehicleAttribute: "tunnel_category",
    isTimeScoped: false,
    comparatorStatus: "IMPLEMENTED",
  },
];

export const PARAM_FIELD_LABELS: Record<string, string> = {
  maxKg: "Maximum gross weight (kg)",
  maxM: "Maximum height (m)",
  tunnelCategory: "Tunnel category",
};

export type DgRestrictionRecord = {
  id: string;
  code: string;
  name: string;
  kindCode: string;
  dgClasses: string[];
  geometryText: string;
  geomSource: string;
  areaSqKm: string;
  vertexCount: string;
  windowFromMin: number;
  windowToMin: number;
  params: Record<string, string>;
  sourceKind: string;
  sourceRef: string;
  sourceAuthority: string;
  sourceDated: string;
  sourceUrl: string;
  reviewDue: string;
  notes: string;
  isActive: boolean;
  validFrom: string;
  validTo: string;
  reason: string;
  changeNote: string;
  status: string;
  versionNo: string;
  externalId: string;
  comparatorStatus: string;
  publishable: boolean;
  publishBlockReason: string;
  kindName: string;
  updatedAt: string;
};

export const EMPTY_DG_RESTRICTION: Omit<DgRestrictionRecord, "id"> = {
  code: "",
  name: "",
  kindCode: "",
  dgClasses: [],
  geometryText: "",
  geomSource: "",
  areaSqKm: "",
  vertexCount: "",
  windowFromMin: 0,
  windowToMin: 1440,
  params: {},
  sourceKind: "",
  sourceRef: "",
  sourceAuthority: "",
  sourceDated: "",
  sourceUrl: "",
  reviewDue: "",
  notes: "",
  isActive: true,
  validFrom: new Date().toISOString().slice(0, 10),
  validTo: "",
  reason: "New record",
  changeNote: "",
  status: "DRAFT",
  versionNo: "1",
  externalId: "",
  comparatorStatus: "",
  publishable: true,
  publishBlockReason: "",
  kindName: "",
  updatedAt: "",
};

export function paramLabel(key: string) {
  return PARAM_FIELD_LABELS[key] ?? key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
}

export function findKind(kinds: DgRestrictionKind[], code: string) {
  return kinds.find((kind) => kind.code === code) ?? null;
}

export function isPublishableSource(sourceKind: string) {
  return Boolean(sourceKind) && sourceKind !== "ILLUSTRATIVE";
}

export function publishBlockReasonFor(sourceKind: string) {
  if (!sourceKind) return "Select a Source Kind before submitting.";
  if (sourceKind === "ILLUSTRATIVE") {
    return "An illustrative source cannot be published. Use request form 07 for researched restrictions.";
  }
  return "";
}

export function minutesToTime(minutes: number) {
  const clamped = Math.max(0, Math.min(1440, Math.round(minutes)));
  if (clamped === 1440) return "24:00";
  const hours = Math.floor(clamped / 60);
  const mins = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export function timeToMinutes(value: string) {
  const trimmed = value.trim();
  if (trimmed === "24:00") return 1440;
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(mins) || hours > 24 || mins > 59) return null;
  const total = hours * 60 + mins;
  if (total < 0 || total > 1440) return null;
  return total;
}

export function formatWindowLabel(fromMin: number, toMin: number) {
  if (fromMin === 0 && toMin === 1440) return "All day";
  const from = minutesToTime(fromMin);
  const to = minutesToTime(toMin);
  if (fromMin > toMin) return `${from}–${to} (+1)`;
  return `${from}–${to}`;
}

export function formatClassesLabel(classes: string[]) {
  return classes.length ? classes.join(", ") : "All vehicles";
}

export function parseGeometryText(raw: string): { ok: true; geometry: Record<string, unknown> } | { ok: false; error: string } {
  if (!raw.trim()) return { ok: false, error: "Geometry (GeoJSON) is required." };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Geometry must be valid JSON." };
  }
  const root = asRecord(parsed);
  if (!root) return { ok: false, error: "geometry must be a GeoJSON Polygon" };
  if (root.type === "Feature") {
    const geometry = asRecord(root.geometry);
    if (!geometry) return { ok: false, error: "geometry must be a GeoJSON Polygon" };
    return parseGeometryText(JSON.stringify(geometry));
  }
  if (root.type === "FeatureCollection" && Array.isArray(root.features) && root.features[0]) {
    return parseGeometryText(JSON.stringify(root.features[0]));
  }
  if (textValue(root.type) !== "Polygon") {
    return { ok: false, error: "geometry.type must be Polygon" };
  }
  if (!Array.isArray(root.coordinates) || !Array.isArray(root.coordinates[0])) {
    return { ok: false, error: "geometry.coordinates is invalid" };
  }
  return { ok: true, geometry: root };
}

export function computeGeometryMetrics(geometryText: string) {
  const parsed = parseGeometryText(geometryText);
  if (!parsed.ok) return { areaSqKm: "", vertexCount: "", ring: null as number[][] | null };
  const ring = (parsed.geometry.coordinates as number[][][])[0] ?? [];
  if (ring.length < 4) return { areaSqKm: "", vertexCount: "", ring: null };
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const point of ring) {
    const lon = Number(point[0]);
    const lat = Number(point[1]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    minLon = Math.min(minLon, lon);
    maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  const meanLat = ((minLat + maxLat) / 2) * (Math.PI / 180);
  const kmPerDegLon = 111.32 * Math.cos(meanLat);
  const kmPerDegLat = 110.57;
  const area = Math.max(0, (maxLon - minLon) * kmPerDegLon) * Math.max(0, (maxLat - minLat) * kmPerDegLat);
  return {
    areaSqKm: area ? (Math.round(area * 1000) / 1000).toString() : "0",
    vertexCount: String(ring.length),
    ring,
  };
}

export type DgFieldErrors = Partial<Record<string, string>>;

export function validateDgRestrictionForm(
  values: Omit<DgRestrictionRecord, "id">,
  kinds: DgRestrictionKind[],
): DgFieldErrors {
  const errors: DgFieldErrors = {};
  if (!values.code.trim()) errors.code = "Zone Code is required.";
  if (!values.name.trim()) errors.name = "Restriction is required.";
  if (!values.kindCode.trim()) errors.kindCode = "Kind is required.";
  const kind = findKind(kinds, values.kindCode);
  if (values.kindCode && !kind) errors.kindCode = "Kind is invalid.";

  const geometry = parseGeometryText(values.geometryText);
  if (!geometry.ok) errors.geometry = geometry.error;

  if (!values.geomSource.trim()) errors.geomSource = "Geometry Source is required.";
  else if (!DG_GEOM_SOURCES.includes(values.geomSource as (typeof DG_GEOM_SOURCES)[number])) {
    errors.geomSource = "Geometry Source is required.";
  }

  if (values.windowFromMin === values.windowToMin) {
    errors.windowFromMin = "Window From and Window To cannot be equal.";
  }

  if (kind) {
    for (const key of kind.requiredParams) {
      const raw = values.params[key]?.trim() ?? "";
      const type = kind.paramTypes[key] ?? "string";
      if (!raw) {
        errors[`params.${key}`] = `${paramLabel(key)} is required.`;
        continue;
      }
      if (type === "integer") {
        const n = Number(raw);
        if (!Number.isInteger(n)) errors[`params.${key}`] = `${paramLabel(key)} must be an integer.`;
      } else if (type === "number") {
        const n = Number(raw);
        if (!Number.isFinite(n)) errors[`params.${key}`] = `${paramLabel(key)} must be a number.`;
      } else if (key === "tunnelCategory" && !TUNNEL_CATEGORIES.includes(raw as (typeof TUNNEL_CATEGORIES)[number])) {
        errors[`params.${key}`] = "Tunnel category must be B–E.";
      }
    }
  }

  if (!values.sourceKind.trim()) errors.sourceKind = "Source Kind is required.";
  if (!values.sourceRef.trim() || values.sourceRef.trim().length < 8) {
    errors.sourceRef = "Source Reference must be at least 8 characters.";
  }
  if (values.sourceKind && values.sourceKind !== "ILLUSTRATIVE") {
    if (!values.sourceAuthority.trim()) errors.sourceAuthority = "Issuing Authority is required.";
    if (!values.sourceDated.trim()) errors.sourceDated = "Source Dated is required.";
  }
  if (!values.reviewDue.trim()) errors.reviewDue = "Review Due is required.";
  if (!values.validFrom.trim()) errors.validFrom = "Valid From is required.";
  if (values.validFrom && values.reviewDue && values.reviewDue <= values.validFrom) {
    errors.reviewDue = "Review Due must be after Valid From.";
  }
  if (values.validFrom && values.validTo && values.validTo < values.validFrom) {
    errors.validTo = "Valid To must be on or after Valid From.";
  }
  if (!values.reason.trim()) errors.reason = "Reason for Change is required.";
  if (!values.status.trim()) errors.status = "Status is required.";
  if (!values.versionNo.trim()) errors.versionNo = "Version No. is required.";
  return errors;
}

function mapKind(item: Record<string, unknown>): DgRestrictionKind {
  const paramTypes = asRecord(item.paramTypes) ?? {};
  return {
    code: textValue(item.code),
    name: textValue(item.name),
    requiredParams: Array.isArray(item.requiredParams)
      ? item.requiredParams.map((entry) => textValue(entry)).filter(Boolean)
      : [],
    paramTypes: Object.fromEntries(
      Object.entries(paramTypes).map(([key, value]) => [key, textValue(value)]),
    ),
    vehicleAttribute: item.vehicleAttribute == null ? null : textValue(item.vehicleAttribute),
    isTimeScoped: item.isTimeScoped === true,
    comparatorStatus: textValue(item.comparatorStatus) || "IMPLEMENTED",
  };
}

function mapParams(value: unknown): Record<string, string> {
  const record = asRecord(value) ?? {};
  return Object.fromEntries(
    Object.entries(record).map(([key, entry]) => [key, entry == null ? "" : String(entry)]),
  );
}

export function mapDgRestriction(item: Record<string, unknown>): DgRestrictionRecord {
  const sourceKind = textValue(item.sourceKind);
  const geometry = item.geometry == null ? "" : typeof item.geometry === "string" ? item.geometry : JSON.stringify(item.geometry, null, 2);
  const publishable = item.publishable === true || (item.publishable == null && isPublishableSource(sourceKind));
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    kindCode: textValue(item.kindCode),
    dgClasses: Array.isArray(item.dgClasses) ? item.dgClasses.map((entry) => textValue(entry)).filter(Boolean) : [],
    geometryText: geometry,
    geomSource: textValue(item.geomSource),
    areaSqKm: item.areaSqKm == null ? "" : textValue(item.areaSqKm),
    vertexCount: item.vertexCount == null ? "" : textValue(item.vertexCount),
    windowFromMin: Number(item.windowFromMin) || 0,
    windowToMin: Number(item.windowToMin) || 0,
    params: mapParams(item.params),
    sourceKind,
    sourceRef: textValue(item.sourceRef),
    sourceAuthority: textValue(item.sourceAuthority),
    sourceDated: dateValue(item.sourceDated),
    sourceUrl: textValue(item.sourceUrl),
    reviewDue: dateValue(item.reviewDue),
    notes: textValue(item.notes),
    isActive: item.isActive !== false && textValue(item.isActive) !== "No",
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason) || "New record",
    changeNote: textValue(item.changeNote),
    status: textValue(item.status) || "DRAFT",
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
    comparatorStatus: textValue(item.comparatorStatus),
    publishable,
    publishBlockReason: textValue(item.publishBlockReason) || publishBlockReasonFor(sourceKind),
    kindName: textValue(item.kindName),
    updatedAt: dateValue(item.updatedAt),
  };
}

function toApiParams(values: Omit<DgRestrictionRecord, "id">, kind: DgRestrictionKind | null) {
  if (!kind) return {};
  const params: Record<string, unknown> = {};
  for (const key of kind.requiredParams) {
    const raw = values.params[key]?.trim() ?? "";
    const type = kind.paramTypes[key] ?? "string";
    if (type === "integer") params[key] = Number.parseInt(raw, 10);
    else if (type === "number") params[key] = Number(raw);
    else params[key] = raw;
  }
  return params;
}

function toBody(values: Omit<DgRestrictionRecord, "id">, kinds: DgRestrictionKind[], versionNo?: number) {
  const geometry = parseGeometryText(values.geometryText);
  if (!geometry.ok) throw new Error(geometry.error);
  const kind = findKind(kinds, values.kindCode);
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    kindCode: values.kindCode.trim().toUpperCase(),
    dgClasses: values.dgClasses,
    geometry: geometry.geometry,
    geomSource: pickEnum(values.geomSource, DG_GEOM_SOURCES, {}, "SKETCHED"),
    windowFromMin: values.windowFromMin,
    windowToMin: values.windowToMin,
    params: toApiParams(values, kind),
    sourceKind: pickEnum(values.sourceKind, DG_SOURCE_KINDS, {}, "ILLUSTRATIVE"),
    sourceRef: values.sourceRef.trim(),
    sourceAuthority: values.sourceAuthority.trim() || null,
    sourceDated: values.sourceDated.trim() || null,
    sourceUrl: values.sourceUrl.trim() || null,
    reviewDue: values.reviewDue.trim(),
    notes: values.notes.trim() || null,
    isActive: values.isActive,
    validFrom: values.validFrom.trim(),
    validTo: values.validTo.trim() || null,
    reason: changeReason(values.reason),
    changeNote: values.changeNote.trim() || null,
    externalId: values.externalId.trim() || null,
  };
  if (versionNo) body.versionNo = versionNo;
  return body;
}

export async function listDgRestrictionKinds(token: string): Promise<DgRestrictionKind[]> {
  try {
    const parsed = await requestMdm(
      token,
      KINDS_URL,
      { method: "GET" },
      "Unable to load DG restriction kinds.",
      "Unable to reach the DG restriction kinds service.",
    );
    const items = Array.isArray(parsed) ? parsed : listItems(parsed);
    const kinds = items
      .map((item) => asRecord(item))
      .filter((item): item is Record<string, unknown> => Boolean(item))
      .map(mapKind)
      .filter((item) => item.code);
    if (kinds.length) return kinds;
  } catch {
    // Part B may not expose a kinds route; seed catalogue mirrors the DB seed.
  }
  return SEED_DG_KIND_CATALOGUE;
}

export async function listDgRestrictionZones(
  token: string,
  filters: { q?: string; status?: string; kindCode?: string; sourceKind?: string; reviewDueBefore?: string } = {},
): Promise<DgRestrictionRecord[]> {
  const url = new URL(URL);
  url.searchParams.set("page", "1");
  url.searchParams.set("pageSize", "100");
  url.searchParams.set("sort", "updatedAt");
  if (filters.q?.trim()) url.searchParams.set("q", filters.q.trim());
  if (filters.status?.trim()) url.searchParams.set("status", filters.status.trim());
  if (filters.kindCode?.trim()) url.searchParams.set("kindCode", filters.kindCode.trim());
  if (filters.sourceKind?.trim()) url.searchParams.set("sourceKind", filters.sourceKind.trim());
  if (filters.reviewDueBefore?.trim()) url.searchParams.set("reviewDueBefore", filters.reviewDueBefore.trim());
  const parsed = await requestMdm(
    token,
    url.toString(),
    { method: "GET" },
    "Unable to load DG restriction zones.",
    "Unable to reach the DG restriction zone service.",
  );
  return listItems(parsed).map(mapDgRestriction).filter((item) => item.id);
}

export async function getDgRestrictionZone(token: string, id: string): Promise<DgRestrictionRecord> {
  const parsed = await requestMdm(
    token,
    `${URL}/${encodeURIComponent(id)}`,
    { method: "GET" },
    "Unable to load this DG restriction zone.",
    "Unable to reach the DG restriction zone service.",
  );
  const item = oneItem(parsed);
  if (!item) throw new Error("DG Restriction Zone was not found.");
  const record = mapDgRestriction(item);
  if (!record.id) throw new Error("DG Restriction Zone was not found.");
  return record;
}

export async function createDgRestrictionZone(
  token: string,
  values: Omit<DgRestrictionRecord, "id">,
  kinds: DgRestrictionKind[],
) {
  const parsed = await requestMdm(
    token,
    URL,
    { method: "POST", body: JSON.stringify(toBody(values, kinds)) },
    "Unable to create the DG restriction zone.",
    "Unable to reach the DG restriction zone service.",
  );
  return readCreatedId(parsed);
}

export async function updateDgRestrictionZone(
  token: string,
  id: string,
  values: Omit<DgRestrictionRecord, "id">,
  kinds: DgRestrictionKind[],
) {
  const versionNo = Number(values.versionNo);
  await requestMdm(
    token,
    `${URL}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(toBody(values, kinds, Number.isInteger(versionNo) && versionNo > 0 ? versionNo : 1)),
    },
    "Unable to update the DG restriction zone.",
    "Unable to reach the DG restriction zone service.",
  );
}

export async function submitDgRestrictionZone(token: string, id: string, reason: string) {
  await requestMdm(
    token,
    `${URL}/${encodeURIComponent(id)}/submit`,
    { method: "POST", body: JSON.stringify({ reason }) },
    "Unable to submit the DG restriction zone.",
    "Unable to reach the DG restriction zone service.",
  );
}

export function isForbiddenError(error: unknown) {
  return error instanceof MdmClientError && error.status === 403;
}

export function isStaleVersionError(error: unknown) {
  return (
    error instanceof MdmClientError &&
    (error.code === "STALE_VERSION" || /record changed by another user/i.test(error.message))
  );
}
