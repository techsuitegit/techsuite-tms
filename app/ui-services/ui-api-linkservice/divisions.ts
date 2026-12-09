import { apiUrl } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import { rethrowSessionError, withFreshAuthorization } from "@/app/ui-services/ui-api-linkservice/session-token";

export type DivisionRecord = {
  id: string;
  code: string;
  name: string;
  status: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function textValue(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

async function requestJson(token: string, init: RequestInit, fallbackError: string): Promise<unknown> {
  let response: Response;
  try {
    response = await withFreshAuthorization(token, (authorization) =>
      fetch(apiUrl("v1/mdm/divisions"), {
        ...init,
        cache: "no-store",
        headers: {
          Accept: "application/json",
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          Authorization: authorization,
        },
      }),
    );
  } catch (error) {
    rethrowSessionError(error);
    throw new Error("Unable to reach the division service.");
  }

  const parsed: unknown = await response.json().catch(() => null);
  const root = asRecord(parsed) ?? {};
  if (!response.ok) {
    throw new Error(textValue(root.message) || fallbackError);
  }
  return parsed;
}

export async function listDivisions(token: string): Promise<DivisionRecord[]> {
  const parsed = await requestJson(token, { method: "GET" }, "Unable to load divisions.");
  const root = asRecord(parsed);
  const items = Array.isArray(parsed)
    ? parsed
    : Array.isArray(root?.items)
      ? root.items
      : [];
  return items
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) => ({
      id: textValue(item.id),
      code: textValue(item.code),
      name: textValue(item.name),
      status: textValue(item.status),
    }))
    .filter((item) => item.id);
}

export async function createDivision(token: string, code: string, name: string): Promise<DivisionRecord> {
  const parsed = await requestJson(
    token,
    { method: "POST", body: JSON.stringify({ code, name }) },
    "Unable to create division.",
  );
  const root = asRecord(parsed) ?? {};
  const id = textValue(root.id);
  if (!id) throw new Error("Division was created but no id was returned.");
  return {
    id,
    code: textValue(root.code) || code,
    name: textValue(root.name) || name,
    status: textValue(root.status) || "PUBLISHED",
  };
}
