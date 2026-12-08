import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { supabase } from "../../infrastructure/supabase/supabase";
import type { AccountRow } from "../../infrastructure/supabase/database.types";
import {
  ConfirmDialog,
  Empty,
  ErrorBox,
  Spinner,
  Tag,
  useDialogKeyboard,
} from "../../shared/components/ui";
import { Icon } from "../../shared/components/Icon";
import { useToast } from "../../shared/components/Toast";
import { ROLES } from "../../domain/clinical/constants";
import type { Role } from "../../domain/clinical/models";
import { useAuth } from "../auth/AuthProvider";
import { accountMail } from "../auth/accountApi";
import { useSubmission } from "../../shared/hooks/useSubmission";
import { InviteUserForm } from "./InviteUserForm";
import "./accounts-panel.css";

type Action =
  | "approve"
  | "suspend"
  | "reactivate"
  | "cancel"
  | "permanent_delete"
  | "role"
  | "revoke"
  | "repair"
  | "resend_activation"
  | "admin_recover";
type Pending = { account: AccountRow; action: Action; role?: Role };
type Filter =
  | "all"
  | "active"
  | "pending"
  | "suspended"
  | "retired"
  | "missing";
const labels: Record<Action, string> = {
  approve: "Approve",
  suspend: "Suspend",
  reactivate: "Reactivate",
  cancel: "Cancel invitation",
  permanent_delete: "Permanently delete",
  role: "Change role",
  revoke: "Revoke sessions",
  repair: "Repair profile",
  resend_activation: "Resend activation",
  admin_recover: "Send password recovery",
};
const filters: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending" },
  { value: "suspended", label: "Suspended" },
  { value: "retired", label: "Retired" },
  { value: "missing", label: "Missing profile" },
];
function group(p: AccountRow): Exclude<Filter, "all"> {
  if (p.missing_profile) return "missing";
  if (p.account_status === "deleted" || p.account_status === "cancelled")
    return "retired";
  if (p.account_status === "suspended") return "suspended";
  if (p.account_status === "approved" && p.activated_at) return "active";
  return "pending";
}
function status(p: AccountRow) {
  if (p.missing_profile) return "Missing profile";
  if (p.account_status === "deleted") return "Retired";
  if (p.account_status === "cancelled") return "Invitation cancelled";
  if (p.account_status === "suspended") return "Suspended";
  if (!p.activated_at)
    return p.account_status === "approved"
      ? "Awaiting activation (approved)"
      : "Awaiting activation and approval";
  return p.account_status === "approved" ? "Active" : "Waiting for approval";
}
function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString() : "Never / unavailable";
}
function name(p: AccountRow) {
  return p.full_name || p.email || "Unnamed user";
}

function DeleteDialog({
  account,
  busy,
  onCancel,
  onConfirm,
}: {
  account: AccountRow;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (confirmation: string) => void;
}) {
  const [confirmation, setConfirmation] = useState("");
  const ref = useDialogKeyboard(busy, onCancel);
  const id = useId();
  return (
    <div
      className="dialog-backdrop"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        className="dialog stack-s account-delete-dialog"
        ref={ref}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-message`}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="account-delete-icon">
          <Icon name="trash" />
        </span>
        <h2 id={`${id}-title`}>Permanently delete account?</h2>
        <div className="account-delete-target">
          <strong>{name(account)}</strong>
          <div className="muted">{account.email || "Email unavailable"}</div>
          <div className="hint">
            {account.role ?? "No role"} · {status(account)}
          </div>
        </div>
        <p id={`${id}-message`} className="muted">
          The login account, password, sessions and outstanding invitations will
          be removed permanently. A read-only entry will remain under Deleted
          accounts, and clinical history will be preserved. This action cannot
          be undone.
        </p>
        <label htmlFor={`${id}-confirmation`}>
          Type <strong>DELETE</strong> to confirm
        </label>
        <input
          id={`${id}-confirmation`}
          className="input"
          placeholder="DELETE"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={confirmation}
          disabled={busy}
          onChange={(e) => setConfirmation(e.target.value)}
        />
        <div className="row wrap account-delete-actions">
          <button
            type="button"
            className="btn btn-outline"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy || confirmation !== "DELETE"}
            onClick={() => onConfirm(confirmation)}
          >
            {busy ? "Deleting…" : "Permanently delete"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AccountsPanel() {
  const { profile: me } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [pending, setPending] = useState<Pending | null>(null);
  const [showAudit, setShowAudit] = useState(false);
  const [filter, setFilter] = useState<Filter>("active");
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const { busy, begin, end } = useSubmission();
  const q = useQuery({
    queryKey: ["accounts"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("account_list");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    refetchInterval: 60_000,
  });
  const audit = useQuery({
    queryKey: ["account-audit"],
    enabled: showAudit,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("account_audit_list");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  const deleted = useQuery({
    queryKey: ["deleted-accounts"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("account_deleted_list");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    refetchInterval: 60_000,
  });
  const rows = q.data ?? [];
  const missingCount = rows.filter((p) => group(p) === "missing").length;
  const selectedFilter =
    filter === "missing" && !missingCount ? "active" : filter;
  const deletedRows = deleted.data ?? [];
  const adminCount = rows.filter(
    (p) => p.role === "admin" && group(p) === "active",
  ).length;
  useEffect(() => {
    if (!openMenu) return;
    function outside(e: PointerEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setOpenMenu(null);
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        menuRef.current?.querySelector("button")?.focus();
        setOpenMenu(null);
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [openMenu]);
  function ask(request: Pending) {
    setOpenMenu(null);
    setPending(request);
  }
  async function execute(request: Pending, confirmation?: string) {
    if (request.action === "permanent_delete" && confirmation !== "DELETE")
      return;
    if (!begin()) return;
    try {
      const { account, action, role } = request;
      if (action === "resend_activation" || action === "admin_recover")
        await accountMail({ action, target: account.id });
      else if (action === "permanent_delete") {
        const { error } = await supabase.rpc("account_permanent_delete", {
          target: account.id,
          confirmation: confirmation!,
        });
        if (error) throw new Error(error.message);
        qc.setQueryData<AccountRow[]>(["accounts"], (old) =>
          old?.filter((p) => p.id !== account.id),
        );
      } else {
        const { error } = await supabase.rpc("account_manage", {
          target: account.id,
          operation: action,
          ...(role ? { new_role: role } : {}),
        });
        if (error) throw new Error(error.message);
      }
      setPending(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["accounts"] }),
        qc.invalidateQueries({ queryKey: ["profiles"] }),
        qc.invalidateQueries({ queryKey: ["account-audit"] }),
        qc.invalidateQueries({ queryKey: ["deleted-accounts"] }),
      ]);
      toast(
        action === "permanent_delete"
          ? "Account permanently deleted"
          : action === "resend_activation" || action === "admin_recover"
          ? "Email request accepted"
          : "Account updated",
      );
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not update account",
        "error",
      );
    } finally {
      end();
    }
  }
  function control(p: AccountRow, action: Action, disabled = false) {
    return (
      <button
        type="button"
        className={`account-menu-action ${
          ["permanent_delete", "cancel", "suspend"].includes(action)
            ? "account-menu-danger"
            : ""
        }`}
        disabled={busy || disabled}
        onClick={() => ask({ account: p, action })}
      >
        {action === "permanent_delete" && <Icon name="trash" />}
        {labels[action]}
      </button>
    );
  }
  const visible = rows.filter(
    (p) => selectedFilter === "all" || group(p) === selectedFilter,
  );
  return (
    <div className="stack accounts-panel">
      <InviteUserForm />
      <section className="stack-s" aria-label="Team accounts">
        <div>
          <h2 className="section-title">Team members</h2>
          <p className="hint">Manage staff accounts and clinical access.</p>
        </div>
        <div
          className="account-filters"
          role="group"
          aria-label="Account status filters"
        >
          {filters
            .filter((f) => f.value !== "missing" || missingCount > 0)
            .map((f) => (
              <button
                type="button"
                key={f.value}
                aria-pressed={selectedFilter === f.value}
                className={`account-filter ${
                  selectedFilter === f.value ? "selected" : ""
                }`}
                onClick={() => {
                  setOpenMenu(null);
                  setFilter(f.value);
                }}
              >
                {f.label}
                <span>
                  {
                    rows.filter(
                      (p) => f.value === "all" || group(p) === f.value,
                    ).length
                  }
                </span>
              </button>
            ))}
        </div>
        {q.isLoading && <Spinner />}
        {q.error && (
          <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
        )}
        {q.data && !visible.length && (
          <Empty
            title={
              selectedFilter === "all"
                ? "No users yet"
                : "No accounts in this status"
            }
          />
        )}
        {visible.map((p) => {
          const self = p.id === me?.id,
            retired = group(p) === "retired",
            lastAdmin =
              p.role === "admin" && group(p) === "active" && adminCount <= 1;
          const expanded = openMenu === p.id;
          return (
            <article
              key={p.id}
              className="card account-card"
              aria-label={`Account for ${name(p)}`}
            >
              <div className="account-card-head">
                <div className="account-avatar" aria-hidden="true">
                  {name(p)
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((n) => n[0]?.toUpperCase())
                    .join("")}
                </div>
                <div className="account-identity">
                  <strong>{name(p)}</strong>{" "}
                  {self && <Tag tone="primary">You</Tag>}
                  <div className="muted">{p.email || "Email unavailable"}</div>
                  <div className="hint">{p.role ?? "No role"}</div>
                </div>
                {!self && (
                  <div
                    className="account-menu-anchor"
                    ref={expanded ? menuRef : undefined}
                  >
                    <button
                      type="button"
                      className="btn btn-outline account-menu-toggle"
                      aria-label={`Actions for ${name(p)}`}
                      aria-expanded={expanded}
                      aria-controls={expanded ? `actions-${p.id}` : undefined}
                      disabled={busy}
                      onClick={() => setOpenMenu(expanded ? null : p.id)}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width="22"
                        height="22"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="5" r="1.8" />
                        <circle cx="12" cy="12" r="1.8" />
                        <circle cx="12" cy="19" r="1.8" />
                      </svg>
                    </button>
                    {expanded && (
                      <div
                        className="account-menu"
                        id={`actions-${p.id}`}
                        role="group"
                        aria-label={`Administrative actions for ${name(p)}`}
                      >
                        {p.missing_profile ? (
                          control(p, "repair")
                        ) : retired ? (
                          control(p, "permanent_delete")
                        ) : (
                          <>
                            <label
                              className="account-menu-role"
                              htmlFor={`role-${p.id}`}
                            >
                              Change role
                              <select
                                id={`role-${p.id}`}
                                className="input"
                                value={p.role ?? "nurse"}
                                disabled={busy || lastAdmin}
                                onChange={(e) =>
                                  ask({
                                    account: p,
                                    action: "role",
                                    role: e.target.value as Role,
                                  })
                                }
                              >
                                {ROLES.map((r) => (
                                  <option key={r} value={r}>
                                    {r.charAt(0).toUpperCase() + r.slice(1)}
                                  </option>
                                ))}
                              </select>
                            </label>
                            {p.account_status === "pending" &&
                              control(p, "approve")}
                            {p.account_status === "suspended"
                              ? control(p, "reactivate")
                              : control(p, "suspend", lastAdmin)}
                            {p.account_status !== "suspended" &&
                              (!p.activated_at
                                ? control(p, "resend_activation")
                                : control(p, "admin_recover"))}
                            {!p.activated_at && control(p, "cancel")}
                            {control(p, "revoke")}
                            <div className="account-menu-divider" />
                            {control(
                              p,
                              "permanent_delete",
                              p.account_status !== "suspended" || lastAdmin,
                            )}
                            {p.account_status !== "suspended" && (
                              <span className="account-menu-note hint">
                                Suspend this account
                                {!p.activated_at
                                  ? " or cancel its invitation"
                                  : ""}{" "}
                                first.
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <span className={`account-status account-status-${group(p)}`}>
                {status(p)}
              </span>
              <div className="hint">
                Last Auth sign-in: {formatDate(p.last_sign_in_at)}
              </div>
              {p.activated_at && (
                <div className="hint">
                  Activated: {formatDate(p.activated_at)}
                </div>
              )}
            </article>
          );
        })}
      </section>
      <details
        className="card deleted-accounts"
        aria-label="Deleted accounts archive"
      >
        <summary className="deleted-accounts-summary">
          <span>
            <strong>Deleted accounts</strong>{" "}
            <span className="deleted-account-count">
              {deleted.isSuccess ? deletedRows.length : "—"}
            </span>
            <span className="hint deleted-accounts-description">
              Read-only history of permanently removed login accounts.
            </span>
          </span>
          <svg
            className="deleted-accounts-chevron"
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>
        <div className="stack-s deleted-accounts-body">
          {deleted.isLoading && <Spinner />}
          {deleted.error && (
            <ErrorBox
              error={deleted.error}
              onRetry={() => void deleted.refetch()}
            />
          )}
          {deleted.isSuccess && deletedRows.length === 0 && (
            <p className="muted">No permanently deleted accounts.</p>
          )}
          {deletedRows.map((p) => (
            <article
              key={p.id}
              className="deleted-account-row"
              aria-label={`Deleted account for ${p.full_name || p.id}`}
            >
              <div className="account-identity">
                <strong>{p.full_name || "Unnamed / unavailable user"}</strong>
                <div className="hint">
                  {p.role ?? "Role unavailable"} · Deleted{" "}
                  {formatDate(p.deleted_at)}
                </div>
                <div className="hint deleted-account-id">ID: {p.id}</div>
              </div>
              <span className="account-status">Deleted</span>
            </article>
          ))}
        </div>
      </details>
      <p className="hint">
        Activation and approval are independent. Suspend an account or cancel
        its invitation before permanent deletion. Historical clinical
        attribution is preserved. The server protects the last activated,
        approved administrator.
      </p>
      <button
        className="btn btn-outline"
        onClick={() => setShowAudit((v) => !v)}
      >
        {showAudit ? "Hide account audit" : "Show account audit"}
      </button>
      {showAudit && (
        <div className="card stack-s">
          <h2>Account audit (latest 100)</h2>
          {audit.isLoading && <Spinner />}
          {audit.error && (
            <ErrorBox
              error={audit.error}
              onRetry={() => void audit.refetch()}
            />
          )}
          {audit.data?.map((event) => (
            <div
              key={event.id}
              className="stack-s"
              style={{ overflowWrap: "anywhere" }}
            >
              <strong>{event.action.replace(/_/g, " ")}</strong>
              <span className="hint">
                {formatDate(event.at)} · Actor:{" "}
                {rows.find((p) => p.id === event.actor_id)?.full_name ||
                  deletedRows.find((p) => p.id === event.actor_id)?.full_name ||
                  event.actor_id ||
                  "System / public request"}{" "}
                · Target:{" "}
                {rows.find((p) => p.id === event.target_id)?.full_name ||
                  deletedRows.find((p) => p.id === event.target_id)
                    ?.full_name ||
                  event.target_id ||
                  "—"}
              </span>
            </div>
          ))}
          {audit.data?.length === 0 && (
            <p className="muted">No account events recorded.</p>
          )}
        </div>
      )}
      {pending &&
        (pending.action === "permanent_delete" ? (
          <DeleteDialog
            key={pending.account.id}
            account={pending.account}
            busy={busy}
            onCancel={() => {
              if (!busy) setPending(null);
            }}
            onConfirm={(value) => void execute(pending, value)}
          />
        ) : (
          <ConfirmDialog
            title={`${labels[pending.action]}?`}
            message={`${name(pending.account)}. ${
              pending.action === "cancel"
                ? "This disables access and invalidates the invitation. The account can then be permanently deleted."
                : pending.action === "role"
                ? `New role: ${pending.role}. The user must sign in again.`
                : pending.action === "repair"
                ? "A missing profile will be recreated with nurse privileges and pending approval."
                : pending.action === "approve"
                ? "Approval does not replace password activation."
                : pending.action === "revoke"
                ? "All existing clinical sessions will be invalidated."
                : "Confirm this account operation."
            }`}
            confirmLabel={labels[pending.action]}
            danger={["cancel", "suspend", "revoke"].includes(pending.action)}
            busy={busy}
            onCancel={() => {
              if (!busy) setPending(null);
            }}
            onConfirm={() => void execute(pending)}
          />
        ))}
    </div>
  );
}
