import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "../../shared/components/Toast";
import { updateProfile } from "../../infrastructure/repositories/patients";
import {
  validatePassword,
  verifyCurrentPassword,
  readableAuthError,
} from "../auth/accountApi";
import { PasswordInput } from "../auth/PasswordInput";
import { useSubmission } from "../../shared/hooks/useSubmission";
import { MIN_PASSWORD_LENGTH } from "../../domain/clinical/constants";
import { InstallPrompt } from "../../shared/components/InstallPrompt";
import { useOutboxItems } from "../../shared/components/background";
import { ConfirmDialog, Segmented } from "../../shared/components/ui";
import { APP_VERSION } from "../../domain/clinical/constants";
import { useTheme, type ThemePref } from "../../styles/useTheme";
import { useAuth } from "../auth/AuthProvider";

export function ProfilePage() {
  const { profile, session, signOut, signOutAll, refreshProfile } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(profile?.full_name ?? "");
  const [savingName, setSavingName] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const { busy: pwBusy, begin, end } = useSubmission();
  const [allConfirm, setAllConfirm] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const theme = useTheme();
  const waiting = useOutboxItems(session?.user.id).length;
  const [confirm, setConfirm] = useState(false);

  async function changePassword() {
    setPwError(null);
    const problem = validatePassword(pw, pw2);
    if (problem) {
      setPwError(problem);
      return;
    }
    if (!currentPassword || !session?.user.email) {
      setPwError("Enter your current password.");
      return;
    }
    if (!begin()) return;
    let verified: Awaited<ReturnType<typeof verifyCurrentPassword>> | null =
      null;
    try {
      verified = await verifyCurrentPassword(
        session.user.email,
        currentPassword,
        session.user.id,
      );
      const { error } = await verified.auth.updateUser({ password: pw });
      if (error) {
        setPwError(readableAuthError(error));
        return;
      }
      setPw("");
      setPw2("");
      setCurrentPassword("");
      toast("Password changed. Sign in again.");
      await verified.auth.signOut({ scope: "global" }).catch(() => undefined);
      await signOut();
    } catch (e) {
      setPwError(e instanceof Error ? e.message : "Could not change password.");
    } finally {
      if (verified)
        await verified.auth.signOut({ scope: "local" }).catch(() => undefined);
      end();
    }
  }

  async function saveName() {
    if (!profile) return;
    setSavingName(true);
    try {
      await updateProfile(profile.id, { full_name: name.trim() });
      await refreshProfile();
      await qc.invalidateQueries({ queryKey: ["profiles"] });
      toast("Name saved");
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not save your name",
        "error",
      );
    } finally {
      setSavingName(false);
    }
  }

  return (
    <div className="stack">
      <h1>Your profile</h1>
      <div className="card stack">
        <span className="muted">
          {session?.user.email} · Role: {profile?.role}
        </span>
        <span className="hint">
          Last Auth sign-in:{" "}
          {session?.user.last_sign_in_at
            ? new Date(session.user.last_sign_in_at).toLocaleString()
            : "Unavailable"}
        </span>
        <div className="field">
          <label htmlFor="my-name">Your name (shown as "Recorded by")</label>
          <input
            id="my-name"
            className="input"
            autoComplete="name"
            autoCapitalize="words"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Dr. A. Silva"
          />
        </div>
        <button
          className="btn btn-outline btn-sm"
          style={{ alignSelf: "flex-start" }}
          disabled={
            savingName || !name.trim() || name.trim() === profile?.full_name
          }
          onClick={() => void saveName()}
        >
          {savingName ? "Saving…" : "Save name"}
        </button>
      </div>

      <div className="card stack">
        <h2>Change password</h2>
        <div className="field">
          <label htmlFor="current-pw">Current password</label>
          <PasswordInput
            id="current-pw"
            visibilityLabel="current password"
            autoComplete="current-password"
            value={currentPassword}
            disabled={pwBusy}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="pw1">New password</label>
          <PasswordInput
            id="pw1"
            visibilityLabel="new password"
            className="input"
            disabled={pwBusy}
            autoComplete="new-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="pw2">Type it again</label>
          <PasswordInput
            id="pw2"
            visibilityLabel="confirmation password"
            className="input"
            disabled={pwBusy}
            autoComplete="new-password"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
          />
        </div>
        <span className="hint">
          At least {MIN_PASSWORD_LENGTH} characters. A few random words is a
          good password.
        </span>
        {pwError && (
          <div className="error-box" role="alert">
            {pwError}
          </div>
        )}
        <button
          className="btn btn-outline btn-sm"
          style={{ alignSelf: "flex-start" }}
          disabled={pwBusy || !pw}
          onClick={() => void changePassword()}
        >
          {pwBusy ? "Saving…" : "Change password"}
        </button>
      </div>

      <div className="card stack">
        <h2>Appearance</h2>
        <Segmented<ThemePref>
          label="Appearance"
          value={theme.pref}
          onChange={theme.set}
          options={[
            { value: "system", label: "System" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
        />
        <span className="hint">
          Saved on this device only. System follows your phone's setting.
        </span>
      </div>

      <div className="card stack-s">
        <h2>Install</h2>
        <InstallPrompt />
      </div>

      <button
        className="btn btn-outline btn-block"
        onClick={() => (waiting > 0 ? setConfirm(true) : void signOut())}
      >
        Sign out
      </button>
      <button
        className="btn btn-outline btn-block"
        onClick={() => setAllConfirm(true)}
      >
        Sign out all devices
      </button>
      {allConfirm && (
        <ConfirmDialog
          title="Sign out all devices?"
          message="All PainTracker sessions for your account will be revoked. Unsent rounds remain on their original devices."
          confirmLabel="Sign out all devices"
          danger
          onCancel={() => setAllConfirm(false)}
          onConfirm={() =>
            void signOutAll().catch((e) => toast(e.message, "error"))
          }
        />
      )}
      <p className="faint">DP M&amp;R · version {APP_VERSION}</p>

      {confirm && (
        <ConfirmDialog
          title="Sign out with unsent entries?"
          message={`${waiting} ${
            waiting === 1 ? "entry has" : "entries have"
          } not been sent yet. They stay saved on this device and send the next time you sign in on it.`}
          confirmLabel="Sign out anyway"
          danger
          onCancel={() => setConfirm(false)}
          onConfirm={() => void signOut()}
        />
      )}
    </div>
  );
}
