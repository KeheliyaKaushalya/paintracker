import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button, Field } from "../../shared/components/ui";
import { useSubmission } from "../../shared/hooks/useSubmission";
import { accountMail, RECOVERY_MESSAGE } from "./accountApi";
export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const { busy, begin, end } = useSubmission();
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!begin()) return;
    setError("");
    try {
      await accountMail({ action: "recover", email: email.trim() });
      setSent(true);
    } catch {
      setError(
        "Cannot reach the account service. Check your connection and try again.",
      );
    } finally {
      end();
    }
  }
  return (
    <div className="login-wrap official-login">
      <form className="login-card" onSubmit={submit}>
        <h1 style={{ fontSize: 20 }}>Forgot password</h1>
        {sent ? (
          <p role="status">{RECOVERY_MESSAGE}</p>
        ) : (
          <>
            <p className="muted">
              Enter your email address to request a password or activation link.
            </p>
            <Field id="recovery-email" label="Email">
              <input
                id="recovery-email"
                type="email"
                className="input"
                required
                autoComplete="email"
                autoCapitalize="off"
                value={email}
                disabled={busy}
                onChange={(e) => setEmail(e.target.value)}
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
              disabled={busy || !email.trim()}
            >
              {busy ? "Sending…" : "Send password link"}
            </Button>
          </>
        )}
        <Link to="/login">Back to login</Link>
      </form>
    </div>
  );
}
