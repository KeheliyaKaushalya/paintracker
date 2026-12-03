import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { createClient } from "@supabase/supabase-js";

import {
  Button,
  Field,
  Spinner,
} from "../../shared/components/ui";

import { useSubmission } from "../../shared/hooks/useSubmission";
import { MIN_PASSWORD_LENGTH } from "../../domain/clinical/constants";
import type { Database } from "../../infrastructure/supabase/database.types";

type State = "checking" | "ready" | "invalid" | "success";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Separate client exclusively for invitation and recovery flows.
// Never reuse the normal application's authenticated session.
const passwordClient = createClient<Database>(
  url || "http://localhost:54321",
  key || "missing-key",
  {
    auth: {
      storageKey: "paintracker-password-setup",
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  },
);

export function SetPasswordPage() {
  const navigate = useNavigate();
  const started = useRef(false);
  const expectedUserId = useRef<string | null>(null);

  const [state, setState] = useState<State>("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { busy, begin, end } = useSubmission();

  useEffect(() => {
    if (started.current) return;

    started.current = true;

    async function init() {
      try {
        const hashParams = new URLSearchParams(
          window.location.hash.replace(/^#/, ""),
        );

        const queryParams = new URLSearchParams(
          window.location.search,
        );

        const accessToken = hashParams.get("access_token");
        const refreshToken = hashParams.get("refresh_token");
        const type = hashParams.get("type");

        const linkError =
          hashParams.get("error") ||
          hashParams.get("error_code") ||
          queryParams.get("error") ||
          queryParams.get("error_code");

        // Remove sensitive tokens from the address bar.
        window.history.replaceState(
          null,
          "",
          window.location.pathname,
        );

        // Reject expired or invalid links.
        if (linkError) {
          setState("invalid");
          return;
        }

        // Only accept invitation and password recovery links.
        if (type !== "invite" && type !== "recovery") {
          setState("invalid");
          return;
        }

        // Never fall back to an existing application session.
        if (!accessToken || !refreshToken) {
          setState("invalid");
          return;
        }

        const {
          data: sessionData,
          error: sessionError,
        } = await passwordClient.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

        if (sessionError || !sessionData.session) {
          setState("invalid");
          return;
        }

        // Verify the authenticated user with Supabase.
        const {
          data: { user },
          error: userError,
        } = await passwordClient.auth.getUser();

        if (
          userError ||
          !user ||
          user.id !== sessionData.session.user.id
        ) {
          setState("invalid");
          return;
        }

        expectedUserId.current = user.id;

        setEmail(user.email ?? "");
        setState("ready");
      } catch {
        setState("invalid");
      }
    }

    void init();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();

    if (state !== "ready") return;

    setError(null);

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(
        `Use at least ${MIN_PASSWORD_LENGTH} characters`,
      );
      return;
    }

    if (password !== confirm) {
      setError("The two passwords do not match");
      return;
    }

    if (!begin()) return;

    try {
      // Verify the session again before changing the password.
      const {
        data: { user },
        error: userError,
      } = await passwordClient.auth.getUser();

      if (
        userError ||
        !user ||
        !expectedUserId.current ||
        user.id !== expectedUserId.current
      ) {
        setState("invalid");
        return;
      }

      const { error: updateError } =
        await passwordClient.auth.updateUser({
          password,
        });

      if (updateError) {
        setError(updateError.message);
        return;
      }

      // Password update succeeded.
      setPassword("");
      setConfirm("");
      expectedUserId.current = null;

      setState("success");

      // End only the temporary password setup session.
      await passwordClient.auth
        .signOut({ scope: "local" })
        .catch(() => undefined);
    } catch {
      setError(
        "Could not complete the request. Please try again.",
      );
    } finally {
      end();
    }
  }

  if (state === "checking") {
    return <Spinner label="Verifying your secure link" />;
  }

  return (
    <div className="login-wrap">
      <form
        className="login-card"
        onSubmit={submit}
        noValidate
      >
        <h1 style={{ fontSize: 20 }}>
          {state === "success"
            ? "Password saved"
            : "Set your password"}
        </h1>

        {state === "invalid" ? (
          <>
            <div className="error-box" role="alert">
              This invitation or password recovery link is
              invalid, expired or has already been used.
              Ask an administrator to send a new link.
            </div>

            <Button
              className="btn btn-primary btn-block"
              type="button"
              onClick={() =>
                navigate("/login", { replace: true })
              }
            >
              Back to login
            </Button>
          </>
        ) : state === "success" ? (
          <>
            <p role="status">
              Your password has been saved successfully.
              You can now sign in using your email address
              and new password.
            </p>

            {email && (
              <p className="muted">
                Account: <strong>{email}</strong>
              </p>
            )}

            <Button
              className="btn btn-primary btn-block"
              type="button"
              onClick={() =>
                navigate("/login", { replace: true })
              }
            >
              Continue to login
            </Button>
          </>
        ) : (
          <>
            {email && (
              <div
                style={{
                  padding: "12px",
                  borderRadius: "10px",
                  background: "rgba(128, 128, 128, 0.08)",
                  overflowWrap: "anywhere",
                }}
              >
                <div className="muted">
                  Setting password for
                </div>

                <strong>{email}</strong>
              </div>
            )}

            <Field
              id="sp-pw"
              label="New password"
              hint={`At least ${MIN_PASSWORD_LENGTH} characters`}
            >
              <input
                id="sp-pw"
                className="input"
                type="password"
                autoComplete="new-password"
                value={password}
                disabled={busy}
                onChange={(e) =>
                  setPassword(e.target.value)
                }
              />
            </Field>

            <Field
              id="sp-pw2"
              label="Confirm password"
            >
              <input
                id="sp-pw2"
                className="input"
                type="password"
                autoComplete="new-password"
                value={confirm}
                disabled={busy}
                onChange={(e) =>
                  setConfirm(e.target.value)
                }
              />
            </Field>

            {error && (
              <div className="error-box" role="alert">
                {error}
              </div>
            )}

            <Button
              className="btn btn-primary btn-block"
              type="submit"
              disabled={
                busy || !password || !confirm
              }
            >
              {busy ? "Saving..." : "Save password"}
            </Button>
          </>
        )}
      </form>
    </div>
  );
}