import { apiUrl } from "@/app/ui-services/ui-api-linkservice/mdm-http";

export type LoginSessionUser = {
  fullName: string;
  email: string;
  role: string;
  phoneNumber?: string;
};

export type LoginSession = {
  accessToken: string;
  refreshToken: string | null;
  user: LoginSessionUser;
};

const LOGIN_URLS = [apiUrl("v1/jwt/login")];

const REFRESH_URLS = [apiUrl("v1/jwt/refresh")];

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function firstString(record: Record<string, unknown> | null, keys: string[]): string | null {
  if (!record) return null;
  for (const key of keys) {
    const match = Object.keys(record).find((entry) => entry.toLowerCase() === key.toLowerCase());
    const value = match ? asString(record[match]) : null;
    if (value) return value;
  }
  return null;
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  const segment = token.split(".")[1];
  if (!segment) return {};
  const b64 = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  try {
    const bytes = Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return asRecord(parsed) ?? {};
  } catch {
    return {};
  }
}

function userFromResponse(root: Record<string, unknown>, token: string, login: string): LoginSessionUser {
  const claims = decodeJwtPayload(token);
  const bodyUser = asRecord(root.user) ?? asRecord(root.data) ?? {};
  const email =
    firstString(claims, ["email", "login", "preferred_username"]) ??
    firstString(bodyUser, ["email", "login"]) ??
    (login.includes("@") ? login : `${login}@local`);
  const fullName =
    firstString(claims, ["name", "shortname"]) ??
    firstString(bodyUser, ["fullName", "name"]) ??
    (email.split("@")[0] ?? login);
  const role = firstString(claims, ["user_type", "role"]) ?? firstString(bodyUser, ["role"]) ?? "User";
  const phoneNumber =
    firstString(claims, ["mobile", "phone", "phone_number"]) ??
    firstString(bodyUser, ["phoneNumber", "phone", "mobile"]) ??
    undefined;

  return { fullName, email, role, ...(phoneNumber ? { phoneNumber } : {}) };
}

function loginProductType() {
  return (
    process.env.NEXT_PUBLIC_PRODUCT_TYPE?.trim() ||
    process.env.PRODUCT_TYPE?.trim() ||
    process.env.NEXT_PUBLIC_IAM_PRODUCT_TYPE?.trim() ||
    process.env.IAM_PRODUCT_TYPE?.trim() ||
    "TMS"
  );
}

function loginEnvironment() {
  return (
    process.env.NEXT_PUBLIC_ENVIRONMENT?.trim() ||
    process.env.ENVIRONMENT?.trim() ||
    process.env.NEXT_PUBLIC_IAM_ENVIRONMENT?.trim() ||
    process.env.IAM_ENVIRONMENT?.trim() ||
    "DEV"
  );
}

export async function requestLoginSession(login: string, password: string): Promise<LoginSession> {
  const payload = JSON.stringify({
    producttype: loginProductType(),
    enviroment: loginEnvironment(),
    login,
    password,
  });
  let response: Response | null = null;
  let lastNetworkError: unknown = null;
  for (const url of LOGIN_URLS) {
    try {
      const next = await fetch(url, {
        method: "POST",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: payload,
        signal: AbortSignal.timeout(25000),
      });
      response = next;
      if (next.status !== 404 && next.status < 500) break;
    } catch (error) {
      lastNetworkError = error;
      response = null;
    }
  }
  if (!response || response.status === 404) {
    if (lastNetworkError) {
      throw new Error(
        "Unable to reach the login service. Check NEXT_PUBLIC_BASE_API_URL and CORS for this browser origin.",
      );
    }
    throw new Error("Unable to reach the login service.");
  }

  const parsed: unknown = await response.json().catch(() => null);
  const root = asRecord(parsed) ?? {};
  const data = asRecord(root.data) ?? root;
  const errorMessage =
    firstString(asRecord(root.error), ["message"]) ??
    firstString(root, ["message", "error"]) ??
    "Invalid login or password.";

  if (!response.ok) {
    throw new Error(errorMessage);
  }

  const accessToken = firstString(root, ["accessToken", "access_token", "token"]) ??
    firstString(data, ["accessToken", "access_token", "token"]);

  if (!accessToken) {
    throw new Error("Login succeeded but no access token was returned.");
  }

  return {
    accessToken,
    refreshToken:
      firstString(root, ["refreshToken", "refresh_token"]) ??
      firstString(data, ["refreshToken", "refresh_token"]),
    user: userFromResponse(root, accessToken, login),
  };
}

export async function requestRefreshSession(refreshToken: string): Promise<LoginSession> {
  const payload = JSON.stringify({ refresh_token: refreshToken });
  let response: Response | null = null;
  for (const url of REFRESH_URLS) {
    try {
      const next = await fetch(url, {
        method: "POST",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: payload,
        signal: AbortSignal.timeout(25000),
      });
      response = next;
      if (next.status !== 404 && next.status < 500) break;
    } catch {
      response = null;
    }
  }
  if (!response) {
    throw new Error("Unable to reach the login service.");
  }

  const parsed: unknown = await response.json().catch(() => null);
  const root = asRecord(parsed) ?? {};
  const data = asRecord(root.data) ?? root;
  const errorMessage =
    firstString(asRecord(root.error), ["message"]) ??
    firstString(root, ["message", "error"]) ??
    "Session expired. Sign in again.";

  if (!response.ok) {
    throw new Error(errorMessage);
  }

  const accessToken =
    firstString(root, ["accessToken", "access_token", "token"]) ??
    firstString(data, ["accessToken", "access_token", "token"]);

  if (!accessToken) {
    throw new Error("Refresh succeeded but no access token was returned.");
  }

  return {
    accessToken,
    refreshToken:
      firstString(root, ["refreshToken", "refresh_token"]) ??
      firstString(data, ["refreshToken", "refresh_token"]) ??
      refreshToken,
    user: userFromResponse(root, accessToken, ""),
  };
}
