import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog, ErrorBox, Spinner } from "../../shared/components/ui";
import { useToast } from "../../shared/components/Toast";
import { supabase } from "../../infrastructure/supabase/supabase";
import { verifyCurrentPassword } from "../auth/accountApi";
import { useAuth } from "../auth/AuthProvider";
import { useWards, useWardCounts } from "./management";
import { exportRecords, type ExportKind } from "./exports";
export function WardsPanel() {
  const wards = useWards(),
    counts = useWardCounts(),
    qc = useQueryClient(),
    toast = useToast();
  const [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [removeWard, setRemoveWard] = useState<string | null>(null);
  const list = [
    ...new Set([
      ...(wards.data ?? []).filter((w) => w.active).map((w) => w.name),
    ]),
  ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  async function change(remove?: string) {
    setBusy(true);
    try {
      const n = name.trim();
      const existing = (wards.data ?? []).find(
        (w) => w.name.trim().toLowerCase() === n.toLowerCase(),
      );
      const result = remove
        ? await supabase
            .from("wards")
            .update({ active: false })
            .eq("name", remove)
            .select()
        : existing
        ? await supabase
            .from("wards")
            .update({ active: true })
            .eq("id", existing.id)
            .select()
        : await supabase.from("wards").insert({ name: n }).select();
      if (result.error) throw new Error(result.error.message);
      if (!result.data?.length)
        throw new Error("No ward changed. Check permissions.");
      setName("");
      await qc.invalidateQueries({ queryKey: ["wards"] });
      toast(remove ? "Ward removed" : "Ward added");
      if (remove) setRemoveWard(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save", "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <h2 className="section-title">Wards ({list.length})</h2>
      {(wards.isLoading || counts.isLoading) && <Spinner />}
      {(wards.error || counts.error) && (
        <ErrorBox error={wards.error || counts.error} />
      )}
      <div className="card">
        {list.map((w) => {
          const patients = (counts.data ?? []).filter(
            (p) => p.ward.trim().toLowerCase() === w.trim().toLowerCase(),
          );
          return (
            <div className="user-row" key={w}>
              <div>
                <strong>{w}</strong>{" "}
                <span className="faint">
                  {patients.filter((p) => p.status === "active").length} active
                  · {patients.length} total
                </span>
              </div>
              <button
                className="btn btn-outline btn-sm"
                disabled={busy || !counts.isSuccess || !wards.isSuccess}
                onClick={() => setRemoveWard(w)}
              >
                Remove
              </button>
            </div>
          );
        })}
      </div>
      <form
        className="card stack-s"
        onSubmit={(e) => {
          e.preventDefault();
          void change();
        }}
      >
        <label htmlFor="new-ward">Add a ward</label>
        <input
          id="new-ward"
          className="input"
          placeholder="e.g. 12 or Surgical HDU"
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          className="btn btn-primary btn-block"
          disabled={
            busy ||
            !name.trim() ||
            !wards.isSuccess ||
            !counts.isSuccess ||
            list.some((w) => w.toLowerCase() === name.trim().toLowerCase())
          }
        >
          Add ward
        </button>
        <p className="hint">
          New wards entered during registration appear automatically. Removing a
          ward hides it from registration suggestions; existing patient records
          retain their ward.
        </p>
      </form>
      {removeWard !== null && (
        <ConfirmDialog
          title="Remove ward?"
          message={`Are you sure you want to remove Ward ${removeWard}? It will no longer appear in ward selection suggestions. Existing patient records will not be deleted.`}
          confirmLabel="Remove ward"
          danger
          busy={busy}
          onCancel={() => {
            if (!busy) setRemoveWard(null);
          }}
          onConfirm={() => {
            if (!busy) void change(removeWard);
          }}
        />
      )}
    </div>
  );
}
export function AccountTools() {
  const { signOut } = useAuth();
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchBusy, setSwitchBusy] = useState(false);
  const toast = useToast();

  async function switchDoctor() {
    setSwitchBusy(true);

    try {
      await signOut();
      setSwitchOpen(false);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not sign out", "error");
    } finally {
      setSwitchBusy(false);
    }
  }

  return (
    <div className="stack">
      <button
        className="btn btn-outline btn-block"
        onClick={() => setSwitchOpen(true)}
      >
        Switch doctor on this device
      </button>

      <p className="card hint">
        This board uses server-side Supabase authentication. Access is
        controlled by account approval and roles. Follow your hospital’s
        patient-data policy.
      </p>

      {switchOpen && (
        <ConfirmDialog
          title="Switch doctor?"
          message="You will be signed out of this account. Another doctor can then sign in on this device."
          confirmLabel="Switch doctor"
          busy={switchBusy}
          onCancel={() => {
            if (!switchBusy) setSwitchOpen(false);
          }}
          onConfirm={() => {
            if (!switchBusy) void switchDoctor();
          }}
        />
      )}
    </div>
  );
}
export function ExportsPanel() {
  const [scope, setScope] = useState("all"),
    [identify, setIdentify] = useState(false),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false);
  const toast = useToast();
  const { session } = useAuth();
  async function run(kind: ExportKind) {
    setBusy(true);
    try {
      if (!session?.user.email) throw new Error("Sign in again");
      const verified = await verifyCurrentPassword(
        session.user.email,
        password,
        session.user.id,
      );
      await verified.auth.signOut({ scope: "local" });
      setPassword("");
      await exportRecords(kind, scope, identify);
      toast("Export prepared");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Export failed", "error");
    } finally {
      setBusy(false);
    }
  }
  const button = (kind: ExportKind, label: string) => (
    <button
      type="button"
      className="btn btn-outline"
      disabled={busy || !password}
      onClick={() => void run(kind)}
    >
      {label}
    </button>
  );
  return (
    <div className="stack">
      <h2 className="section-title">Export records</h2>
      <div className="card stack">
        <label htmlFor="export-scope">Patients to include</label>
        <select
          id="export-scope"
          className="input"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        >
          <option value="all">All patients</option>
          <option value="active">Active patients</option>
          <option value="discharged">Discharged patients</option>
        </select>
        <label>
          <input
            type="checkbox"
            checked={identify}
            onChange={(e) => setIdentify(e.target.checked)}
          />{" "}
          Include patient name and BHT number
        </label>
        <label htmlFor="export-password">Confirm account password</label>
        <input
          id="export-password"
          className="input"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <strong>Spreadsheet (.ods)</strong>
        {button("ods", "Download .ods workbook")}
        <strong>PDF report</strong>
        <div className="export-grid">
          {button("summary", "PDF — summary (latest round)")}
          {button("full", "PDF — full (all rounds)")}
        </div>
        <strong>CSV — one file per section</strong>
        <div className="export-grid">
          {button("patients", "Patients")}
          {button("rounds", "Pain rounds")}
          {button("medications", "Medications")}
          {button("dose", "Dose changes")}
          {button("notes", "Special notes")}
          {button("wards", "Wards")}
        </div>
      </div>
      <p className="card hint">
        Exports require your password and are logged. Free-text fields may
        contain identifiers; de-identified exports omit free-text notes and
        other potentially identifying fields. Store files according to hospital
        policy.
      </p>
    </div>
  );
}
