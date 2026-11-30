const MASTER_WRITE = "mdm.master.write";

function tokenPermissions(token?: string | null): string[] | null {
  if (!token) return null;
  const segment = token.split(".")[1];
  if (!segment) return null;
  const b64 = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  try {
    const parsed: unknown = JSON.parse(atob(padded));
    if (!parsed || typeof parsed !== "object") return null;
    const claims = parsed as Record<string, unknown>;
    const raw = claims.permissions ?? claims.permission;
    if (typeof raw === "string" && raw.trim()) return [raw.trim()];
    if (Array.isArray(raw)) {
      return raw.filter((item): item is string => typeof item === "string" && Boolean(item.trim()));
    }
    return [];
  } catch {
    return null;
  }
}

export function canWriteMasters(role?: string | null, token?: string | null) {
  const listed = tokenPermissions(token);
  if (listed && listed.length > 0) {
    return listed.includes(MASTER_WRITE) || listed.includes("*");
  }
  const value = (role ?? "").trim().toLowerCase();
  if (!value) return true;
  return !/viewer|read.?only|readonly/.test(value);
}

export function canAddFeeType(role?: string | null) {
  const value = (role ?? "").trim().toLowerCase();
  if (!value) return true;
  return /key.?user|admin/.test(value) && canWriteMasters(role);
}
