import "../../styles/branding.css";
import { Button } from "../../shared/components/ui";
import { useSubmission } from "../../shared/hooks/useSubmission";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Field, Spinner } from "../../shared/components/ui";
import { supabase } from "../../infrastructure/supabase/supabase";
import { PasswordInput } from "./PasswordInput";
import { readableAuthError } from "./accountApi";
import { useAuth } from "./AuthProvider";

export function LoginPage() {
  const { loading, session } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, begin, end } = useSubmission();
  const [error, setError] = useState<string | null>(null);

  if (loading) return <Spinner label="Checking your sign-in" />;
  if (session) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!begin()) return;
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setError(readableAuthError(error));
        return;
      }
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== "/login" ? from : "/", { replace: true });
    } catch {
      setError("Could not complete the request. Please try again.");
    } finally {
      end();
    }
  }

  return (
    <div className="login-wrap official-login">
      <form className="login-card" onSubmit={submit} >
        <div className="row">
          
          <div>
            <h1 style={{ fontSize: 20 }}>DP M&amp;R</h1>
            <span className="faint">Pain management ward rounds</span>
          </div>
        </div>
        <Field id="email" label="Email">
          <input
            id="email"
            className="input"
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="off"
            required
            disabled={busy}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field id="password" label="Password">
          <PasswordInput
            id="password"
            className="input"
            autoComplete="current-password"
            required
            disabled={busy}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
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
          disabled={busy || !email || !password}
        >
          {busy ? "Signing in…" : "Sign in"}
        </Button>
        <Link to="/forgot-password">Forgot password?</Link>
        <p className="faint">
          There is no sign-up. Ask an administrator to invite you.
        </p>
      </form>
    </div>
  );
}
