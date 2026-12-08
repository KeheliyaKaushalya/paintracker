import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button, Field } from "../../shared/components/ui";
import { useSubmission } from "../../shared/hooks/useSubmission";
import { MIN_PASSWORD_LENGTH } from "../../domain/clinical/constants";
import {
  isolatedAuthClient,
  readPasswordLink,
  readableAuthError,
  validatePassword,
  isVerifiedEmailSession,
} from "./accountApi";
import { useAuth } from "./AuthProvider";
import { PasswordInput } from "./PasswordInput";

type State = "verify" | "ready" | "invalid" | "success";
// For default email links, bind each Auth request to the exact verified access
// token. Do not import or refresh the link's session in any Supabase client.
async function linkAuthRequest(
  path: string,
  accessToken: string,
  method: "PUT" | "POST",
  body?: object,
) {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Auth configuration missing");
  const response = await fetch(`${url.replace(/\/$/, "")}/auth/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw Object.assign(new Error("Authentication request failed"), {
      code: detail?.error_code ?? detail?.code,
    });
  }
  return response;
}
export function SetPasswordPage() {
  const { session, signOut } = useAuth();
  const [link, setLink] = useState(() =>
    readPasswordLink(window.location.hash, window.location.search),
  );
  const [state, setState] = useState<State>(link ? "verify" : "invalid");
  const client = useRef<ReturnType<typeof isolatedAuthClient> | null>(null);
  const expected = useRef<string | null>(null);
  const bearer = useRef<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { busy, begin, end } = useSubmission();
  useEffect(() => {
    // Remove credentials from browser history. Default Supabase links are already redeemed before redirect.
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname,
    );
    return () => {
      const c = client.current;
      const token = bearer.current;
      client.current = null;
      expected.current = null;
      bearer.current = null;
      if (token)
        void linkAuthRequest("logout?scope=local", token, "POST").catch(
          () => undefined,
        );
      else if (c)
        void c.auth.signOut({ scope: "local" }).catch(() => undefined);
    };
  }, []);
  async function verify() {
    if (!link || !begin()) return;
    setError(null);
    try {
      const c = isolatedAuthClient();
      client.current = c;
      if ("accessToken" in link) {
        const { data: verified, error: verifyError } = await c.auth.getUser(
          link.accessToken,
        );
        if (
          verifyError ||
          !verified.user?.email ||
          !isVerifiedEmailSession(link.accessToken, verified.user.id)
        ) {
          setState("invalid");
          return;
        }
        bearer.current = link.accessToken;
        expected.current = verified.user.id;
        setEmail(verified.user.email);
        setState("ready");
      } else {
        const { data, error } = await c.auth.verifyOtp({
          token_hash: link.token,
          type: link.type,
        });
        if (error || !data.session || !data.user) {
          setState("invalid");
          return;
        }
        const { data: verified, error: verifyError } = await c.auth.getUser();
        if (
          verifyError ||
          !verified.user?.email ||
          verified.user.id !== data.user.id
        ) {
          setState("invalid");
          return;
        }
        expected.current = verified.user.id;
        setEmail(verified.user.email);
        setState("ready");
      }
    } catch {
      setState("invalid");
    } finally {
      setLink(null);
      end();
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (state !== "ready") return;
    const invalid = validatePassword(password, confirm);
    setError(invalid);
    if (invalid || !begin()) return;
    try {
      const c = client.current;
      if (!c || !expected.current) {
        setState("invalid");
        return;
      }
      const token = bearer.current;
      const { data, error } = token
        ? await c.auth.getUser(token)
        : await c.auth.getUser();
      if (
        error ||
        data.user?.id !== expected.current ||
        data.user.email !== email ||
        (token && !isVerifiedEmailSession(token, data.user.id))
      ) {
        setState("invalid");
        return;
      }
      if (token) {
        const response = await linkAuthRequest("user", token, "PUT", {
          password,
        });
        const updated = await response.json();
        if (updated?.id !== expected.current) {
          setState("invalid");
          return;
        }
      } else {
        const { error: updateError } = await c.auth.updateUser({ password });
        if (updateError) {
          setError(readableAuthError(updateError));
          return;
        }
      }
      const target = expected.current;
      setPassword("");
      setConfirm("");
      expected.current = null;
      setState("success");
      // Global revocation applies only to the verified target; the SQL trigger also invalidates clinical JWTs immediately.
      if (token)
        await linkAuthRequest("logout?scope=global", token, "POST").catch(
          () => undefined,
        );
      else await c.auth.signOut({ scope: "global" }).catch(() => undefined);
      bearer.current = null;
      client.current = null;
      if (session?.user.id === target) await signOut();
    } catch (e) {
      setError(readableAuthError(e));
    } finally {
      end();
    }
  }
  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit} noValidate>
        <h1 style={{ fontSize: 20 }}>
          {state === "success" ? "Password saved" : "Set your password"}
        </h1>
        {state === "verify" && (
          <>
            <p className="muted">
              Verify your one-time email link before setting a password. This
              will not use any account already signed in on this device.
            </p>
            <Button
              type="button"
              className="btn btn-primary btn-block"
              disabled={busy}
              onClick={() => void verify()}
            >
              {busy ? "Verifying…" : "Verify secure link"}
            </Button>
          </>
        )}
        {state === "invalid" && (
          <>
            <div className="error-box" role="alert">
              This invitation or recovery link is invalid, expired, already
              used, or from an older version. Request a new link.
            </div>
            <Link to="/forgot-password">Request a new link</Link>
          </>
        )}
        {state === "success" && (
          <>
            <p role="status">
              Your password was saved for <strong>{email}</strong>. Sign in with
              your new password. Administrator approval may still be required.{" "}
              {session && session.user.email !== email
                ? "Another account is signed in on this device. Sign out of that account before signing into this one."
                : ""}
            </p>
          </>
        )}
        {state === "ready" && (
          <>
            <div className="card" style={{ overflowWrap: "anywhere" }}>
              <div className="muted">Setting password for</div>
              <strong>{email}</strong>
            </div>
            <Field
              id="sp-pw"
              label="New password"
              hint={`At least ${MIN_PASSWORD_LENGTH} characters`}
            >
              <PasswordInput
                id="sp-pw"
                visibilityLabel="new password"
                autoComplete="new-password"
                value={password}
                disabled={busy}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <Field id="sp-pw2" label="Confirm password">
              <PasswordInput
                id="sp-pw2"
                visibilityLabel="confirmation password"
                autoComplete="new-password"
                value={confirm}
                disabled={busy}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </Field>
            {error && (
              <div className="error-box" role="alert">
                {error}
              </div>
            )}
            <Button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={busy || !password || !confirm}
            >
              {busy ? "Saving…" : "Save password"}
            </Button>
          </>
        )}
        {!busy && (
          <Link to="/login">
            {state === "success" ? "Continue to login" : "Back to login"}
          </Link>
        )}
      </form>
    </div>
  );
}
