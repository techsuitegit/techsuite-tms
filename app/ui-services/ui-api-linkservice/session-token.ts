import { isAccessTokenFresh } from "@/app/ui-services/ui-api-linkservice/access-token";
import { requestRefreshSession } from "@/app/ui-services/ui-api-linkservice/login-session";
import { useAuthStore } from "@/app/ui-services/state/auth-store";

let refreshInFlight: Promise<string> | null = null;

function looksLikeJwt(token: string) {
  return token.split(".").length >= 2 && token !== "local-session";
}

export function ensureFreshAccessToken(force = false): Promise<string> {
  const { accessToken, refreshToken } = useAuthStore.getState();
  if (!force && accessToken && looksLikeJwt(accessToken) && isAccessTokenFresh(accessToken)) {
    return Promise.resolve(accessToken);
  }
  if (!refreshToken) {
    useAuthStore.getState().logout();
    return Promise.reject(new Error("Session expired. Sign in again."));
  }
  if (!refreshInFlight) {
    const currentRefresh = refreshToken;
    refreshInFlight = requestRefreshSession(currentRefresh)
      .then((session) => {
        const nextRefresh = session.refreshToken ?? currentRefresh;
        useAuthStore.getState().applyTokens(session.accessToken, nextRefresh);
        return session.accessToken;
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "";
        if (!/reach the login service/i.test(message)) {
          useAuthStore.getState().logout();
        }
        throw error instanceof Error ? error : new Error("Session expired. Sign in again.");
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

export async function resolveAccessToken(fallback: string): Promise<string> {
  const { accessToken, refreshToken } = useAuthStore.getState();
  if (!accessToken && !refreshToken) return fallback;
  return ensureFreshAccessToken(false);
}

export async function withFreshAuthorization(
  token: string,
  send: (authorization: string) => Promise<Response>,
): Promise<Response> {
  const before = useAuthStore.getState().accessToken;
  let bearer = await resolveAccessToken(token);
  let response = await send(`Bearer ${bearer}`);
  if (response.status === 401 && bearer === before) {
    const next = await ensureFreshAccessToken(true);
    if (next !== bearer) response = await send(`Bearer ${next}`);
  }
  return response;
}

export function rethrowSessionError(error: unknown): void {
  if (error instanceof Error && /session expired|reach the login service/i.test(error.message)) {
    throw error;
  }
}
