import {
  MIN_PASSWORD_LENGTH,
  IDLE_LOGOUT_MS,
} from "../../domain/clinical/constants";

export const RECOVERY_MESSAGE =
  "If this account can receive a link, check your email. If nothing arrives, contact your administrator.";
export const IDLE_MS = IDLE_LOGOUT_MS;
export const ABSOLUTE_MS = 12 * 60 * 60_000;
export function validatePassword(
  password: string,
  confirmation: string,
): string | null {
  if (Array.from(password).length < MIN_PASSWORD_LENGTH)
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (new TextEncoder().encode(password).length > 72)
    return "Use no more than 72 UTF-8 bytes in your password.";
  if (password !== confirmation) return "The two passwords do not match.";
  return null;
}
export function readableAuthError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  const message = error instanceof Error ? error.message : "";
  if (
    code === "invalid_credentials" ||
    code === "email_not_confirmed" ||
    code === "user_banned"
  )
    return "Email or password is not correct. If needed, request a new password link.";
  if (code === "weak_password")
    return "Choose a stronger password that meets the password requirements.";
  if (code === "same_password")
    return "Choose a password different from your current password.";
  if (
    code === "otp_expired" ||
    code === "session_not_found" ||
    code === "refresh_token_not_found"
  )
    return "This link or session has expired. Request a new link or sign in again.";
  if (
    code === "over_request_rate_limit" ||
    code === "over_email_send_rate_limit" ||
    /429/.test(message)
  )
    return "Too many attempts. Please try again later.";
  if (/network|fetch|offline/i.test(message))
    return "Cannot reach the server. Check your connection and try again.";
  return "Could not complete the request. Please try again or contact your administrator.";
}
type PasswordLinkType = "invite" | "recovery";
export type PasswordLink =
  | { type: PasswordLinkType; token: string }
  | { type: PasswordLinkType; accessToken: string };
// Default Supabase email links carry a session in the fragment. Never take
// bearer credentials from the query string, and never store the refresh token.
export function readPasswordLink(
  hash: string,
  search: string,
): PasswordLink | null {
  const fragment = new URLSearchParams(hash.replace(/^#/, ""));
  const query = new URLSearchParams(search);
  const keys = [
    "type",
    "token_hash",
    "access_token",
    "refresh_token",
    "error",
    "error_code",
    "error_description",
    "code",
  ];
  if (keys.some((k) => fragment.getAll(k).length + query.getAll(k).length > 1))
    return null;
  if (
    ["error", "error_code", "error_description", "code"].some(
      (k) => fragment.has(k) || query.has(k),
    )
  )
    return null;
  const type = fragment.get("type") ?? query.get("type");
  if (type !== "invite" && type !== "recovery") return null;
  const token = fragment.get("token_hash") ?? query.get("token_hash");
  const hasBearer = [fragment, query].some(
    (p) => p.has("access_token") || p.has("refresh_token"),
  );
  if (hasBearer) {
    if (
      token !== null ||
      query.has("access_token") ||
      query.has("refresh_token") ||
      fragment.get("type") !== type
    )
      return null;
    const accessToken = fragment.get("access_token");
    const refreshToken = fragment.get("refresh_token");
    if (
      !accessToken ||
      accessToken.length > 16384 ||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(accessToken) ||
      !refreshToken ||
      refreshToken.length > 2048
    )
      return null;
    return { type, accessToken };
  }
  if (!token || token.length > 512 || !/^[A-Za-z0-9_-]+$/.test(token))
    return null;
  return { type, token };
}
// Call only with a JWT already verified by Auth.getUser(accessToken).
// The URL's type is not a signed claim. OTP AMR is shared by email link types;
// require OTP and reject password-authenticated sessions, fail closed otherwise.
export function isVerifiedEmailSession(
  accessToken: string,
  userId: string,
  now = Date.now(),
): boolean {
  try {
    const raw = accessToken.split(".")[1];
    const claims = JSON.parse(atob(raw.replace(/-/g, "+").replace(/_/g, "/")));
    return (
      claims.sub === userId &&
      typeof claims.exp === "number" &&
      Number.isFinite(claims.exp) &&
      claims.exp * 1000 > now &&
      sessionIdentity(accessToken) !== "unverified" &&
      Array.isArray(claims.amr) &&
      claims.amr.some((a: { method?: string }) => a?.method === "otp") &&
      !claims.amr.some((a: { method?: string }) => a?.method === "password")
    );
  } catch {
    return false;
  }
}
export function sessionIdentity(token: string): string {
  try {
    const payload = token.split(".")[1];
    const id = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
    ).session_id;
    return typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)
      ? id
      : "unverified";
  } catch {
    return "unverified";
  }
}
export function expired(lastActivity: number, started: number, now: number) {
  return now - lastActivity >= IDLE_MS || now - started >= ABSOLUTE_MS;
}
