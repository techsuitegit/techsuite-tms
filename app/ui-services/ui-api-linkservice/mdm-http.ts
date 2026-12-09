import { rethrowSessionError, withFreshAuthorization } from "@/app/ui-services/ui-api-linkservice/session-token";

export const CHANGE_REASONS = ["Correction", "New record", "Regulatory update", "Commercial change"] as const;
export const DEFAULT_DIVISION_ID = "7bd0397e-538e-4a41-9563-e317d4070112";
export const DEFAULT_UOM_L_ID = "d3f8f332-677a-4466-891c-2432150e7ea2";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Join `NEXT_PUBLIC_BASE_API_URL` (e.g. `/api` or `http://host:port/api`) with a path like `v1/mdm/hauliers`. */
export function apiUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_BASE_API_URL ?? "").trim().replace(/\/+$/, "");
  const suffix = path.trim().replace(/^\/+/, "");
  if (!base) {
    throw new Error("NEXT_PUBLIC_BASE_API_URL is not configured.");
  }
  return suffix ? `${base}/${suffix}` : base;
}

export class MdmClientError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "MdmClientError";
    this.status = status;
    this.code = code || undefined;
  }
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function textValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

export function dateValue(value: unknown): string {
  const text = textValue(value);
  return text.length >= 10 ? text.slice(0, 10) : text;
}

export function yesNo(value: unknown): "Yes" | "No" {
  return value === true || textValue(value) === "Yes" ? "Yes" : "No";
}

export function uiStatus(value: unknown): "Active" | "Inactive" {
  const status = textValue(value);
  return status === "PUBLISHED" || status === "Active" ? "Active" : "Inactive";
}

export function changeReason(value: string) {
  return CHANGE_REASONS.includes(value as (typeof CHANGE_REASONS)[number]) ? value : "New record";
}

export function optionalUuid(value: string): string | null {
  const trimmed = value.trim();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

export function optionalNumber(value: string): number | null {
  const cleaned = value.trim().replace(/[%$,/a-z]/gi, "");
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function requiredNumber(value: string, fallback: number) {
  return optionalNumber(value) ?? fallback;
}

export function compactBody(body: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(body).filter(([, value]) => value !== null && value !== "" && value !== undefined),
  );
}

function readMessage(root: Record<string, unknown>, fallback: string) {
  const error = asRecord(root.error);
  const message = textValue(error?.message) || textValue(root.message) || textValue(root.error);
  return message || fallback;
}

export async function requestMdm(
  token: string,
  url: string,
  init: RequestInit,
  fallbackError: string,
  unreachable: string,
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
    throw new Error(unreachable);
  }

  const parsed: unknown = await response.json().catch(() => null);
  const root = asRecord(parsed) ?? {};
  if (!response.ok) {
    const error = asRecord(root.error);
    const code = textValue(error?.code) || textValue(root.code) || undefined;
    throw new MdmClientError(readMessage(root, fallbackError), response.status, code);
  }
  return parsed;
}

export function listItems(parsed: unknown): Record<string, unknown>[] {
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
    .filter((item): item is Record<string, unknown> => Boolean(item));
}

export function oneItem(parsed: unknown): Record<string, unknown> | null {
  const root = asRecord(parsed);
  return asRecord(root?.data) ?? asRecord(root?.item) ?? root;
}

export function readCreatedId(parsed: unknown) {
  const root = asRecord(parsed);
  const nested = asRecord(root?.data);
  return textValue(root?.id) || textValue(nested?.id);
}

export function isConflictError(error: unknown) {
  if (error instanceof MdmClientError && error.status === 409) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /already exists|conflict/i.test(message);
}

export function uniqueCode(base: string, prefix: string) {
  const cleaned = (base.trim().toUpperCase() || prefix).replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  return `${cleaned}-${Date.now().toString(36).toUpperCase()}`;
}

export function pickEnum<T extends string>(value: string, allowed: readonly T[], aliases: Record<string, T>, fallback: T): T {
  const trimmed = value.trim();
  if (allowed.includes(trimmed as T)) return trimmed as T;
  const mapped = aliases[trimmed] ?? aliases[trimmed.toUpperCase()];
  return mapped ?? fallback;
}
