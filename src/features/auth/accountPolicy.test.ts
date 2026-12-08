import { describe, expect, it } from "vitest";
import {
  validatePassword,
  readPasswordLink,
  readableAuthError,
  expired,
  IDLE_MS,
  ABSOLUTE_MS,
  sessionIdentity,
  isVerifiedEmailSession,
} from "./accountPolicy";
import { MIN_PASSWORD_LENGTH } from "../../domain/clinical/constants";
describe("account policy", () => {
  it("uses the shared minimum, exact confirmation and byte cap", () => {
    const minimum = "a".repeat(MIN_PASSWORD_LENGTH);
    expect(validatePassword(minimum.slice(1), minimum.slice(1))).toBe(
      `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
    expect(validatePassword(minimum, minimum)).toBeNull();
    expect(validatePassword(minimum, minimum + "b")).toContain("do not match");
    expect(validatePassword("😀".repeat(19), "😀".repeat(19))).toContain(
      "72 UTF-8",
    );
  });
  it("accepts token hash and default email fragment links", () => {
    expect(readPasswordLink("#token_hash=abc123&type=invite", "")).toEqual({
      type: "invite",
      token: "abc123",
    });
    expect(readPasswordLink("", "?token_hash=abc123&type=recovery")).toEqual({
      type: "recovery",
      token: "abc123",
    });
    expect(
      readPasswordLink(
        "#access_token=abc.def.sig&refresh_token=xyz&type=recovery",
        "",
      ),
    ).toEqual({ type: "recovery", accessToken: "abc.def.sig" });
    expect(
      readPasswordLink(
        "#access_token=abc.def.sig&refresh_token=xyz&type=invite",
        "",
      ),
    ).toEqual({ type: "invite", accessToken: "abc.def.sig" });
    expect(
      readPasswordLink(
        "",
        "?access_token=abc.def.sig&refresh_token=xyz&type=recovery",
      ),
    ).toBeNull();
    expect(
      readPasswordLink(
        "#access_token=abc.def.sig&refresh_token=xyz&type=recovery&token_hash=abc",
        "",
      ),
    ).toBeNull();
    expect(
      readPasswordLink("#access_token=abc.def.sig&type=recovery", ""),
    ).toBeNull();
    expect(
      readPasswordLink("#access_token=abc&refresh_token=xyz&type=recovery", ""),
    ).toBeNull();
    expect(
      readPasswordLink(
        "#access_token=abc.def.sig&refresh_token=xyz&type=recovery&type=invite",
        "",
      ),
    ).toBeNull();
    expect(readPasswordLink("#token_hash=abc&type=signup", "")).toBeNull();
    expect(
      readPasswordLink(
        "#token_hash=abc&type=recovery",
        "?error_code=otp_expired",
      ),
    ).toBeNull();
  });
  it("requires verified email-session claims and matching identity", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const jwt = (methods: string[], exp = 100) =>
      `header.${btoa(
        JSON.stringify({
          sub: id,
          session_id: id,
          exp,
          amr: methods.map((method) => ({ method })),
        }),
      )}.sig`;
    expect(isVerifiedEmailSession(jwt(["otp"]), id, 1000)).toBe(true);
    expect(isVerifiedEmailSession(jwt(["password"]), id, 1000)).toBe(false);
    expect(isVerifiedEmailSession(jwt(["otp", "password"]), id, 1000)).toBe(
      false,
    );
    expect(isVerifiedEmailSession(jwt(["otp"]), "different", 1000)).toBe(false);
    expect(isVerifiedEmailSession(jwt(["otp"]), id, 100000)).toBe(false);
  });
  it("does not distinguish unconfirmed or banned users from wrong credentials", () => {
    expect(readableAuthError({ code: "email_not_confirmed" })).toBe(
      readableAuthError({ code: "invalid_credentials" }),
    );
    expect(readableAuthError({ code: "user_banned" })).toBe(
      readableAuthError({ code: "invalid_credentials" }),
    );
  });
  it("enforces idle and absolute expiry boundaries", () => {
    expect(expired(0, 0, IDLE_MS - 1)).toBe(false);
    expect(expired(0, 0, IDLE_MS)).toBe(true);
    expect(expired(ABSOLUTE_MS - 1, 0, ABSOLUTE_MS)).toBe(true);
  });
  it("never uses raw access tokens as local storage keys", () => {
    expect(sessionIdentity("not-a-jwt")).toBe("unverified");
    const id = "11111111-1111-4111-8111-111111111111";
    expect(
      sessionIdentity(`header.${btoa(JSON.stringify({ session_id: id }))}.sig`),
    ).toBe(id);
  });
});
