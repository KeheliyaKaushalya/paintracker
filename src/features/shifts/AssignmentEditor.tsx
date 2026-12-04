import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type {
  Profile,
  ShiftAssignment,
  ShiftTemplate,
} from "../../domain/clinical/models";
import {
  addDays,
  overlapAssignments,
  rosterAt,
  rosterMembers,
} from "../../domain/clinical/shifts";
import { hhmm } from "../../domain/clinical/dates";
import { useToast } from "../../shared/components/Toast";
import { ErrorBox, Spinner } from "../../shared/components/ui";
import { saveShiftRoster } from "../../infrastructure/repositories/shifts";
import { useShiftAssignments } from "./hooks";
import { ShiftDialog } from "./ShiftDialog";

export function AssignmentEditor({
  initialDate,
  initialTemplate,
  templates,
  profiles,
  userId,
  onClose,
  onSaved,
}: {
  initialDate: string;
  initialTemplate: string;
  templates: ShiftTemplate[];
  profiles: Profile[];
  userId: string;
  onClose: () => void;
  onSaved: (date: string) => void;
}) {
  const [date, setDate] = useState(initialDate);
  const [templateId, setTemplateId] = useState(initialTemplate);
  const q = useShiftAssignments(addDays(date, -1), addDays(date, 1));
  const template = templates.find((t) => t.id === templateId);
  const current = rosterAt(q.data ?? [], date, templateId);
  const choices = templates.filter(
    (t) =>
      t.active || t.id === templateId || !!rosterAt(q.data ?? [], date, t.id),
  );
  const [busy, setBusy] = useState(false);
  return (
    <ShiftDialog title="Assign Staff" onClose={onClose} busy={busy}>
      <div className="shift-two">
        <label className="field">
          Date
          <input
            className="input"
            type="date"
            value={date}
            disabled={busy}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
          />
        </label>
        <label className="field">
          Shift
          <select
            className="input"
            value={templateId}
            disabled={busy}
            onChange={(e) => setTemplateId(e.target.value)}
          >
            {choices.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {hhmm(t.start_time)}
                {!t.active ? " (archived)" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      {q.isPending ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        template && (
          <AssignmentFields
            key={`${date}|${templateId}`}
            date={date}
            template={template}
            templates={templates}
            rows={q.data ?? []}
            current={current}
            profiles={profiles}
            userId={userId}
            busy={busy}
            setBusy={setBusy}
            onClose={onClose}
            onSaved={onSaved}
          />
        )
      )}
    </ShiftDialog>
  );
}
function AssignmentFields({
  date,
  template,
  templates,
  rows,
  current,
  profiles,
  userId,
  busy,
  setBusy,
  onClose,
  onSaved,
}: {
  date: string;
  template: ShiftTemplate;
  templates: ShiftTemplate[];
  rows: ShiftAssignment[];
  current?: ShiftAssignment;
  profiles: Profile[];
  userId: string;
  busy: boolean;
  setBusy: (v: boolean) => void;
  onClose: () => void;
  onSaved: (date: string) => void;
}) {
  const members = rosterMembers(current);
  const [ids, setIds] = useState(() =>
    members.flatMap((m) => (m.profile_id ? [m.profile_id] : [])),
  );
  const [external, setExternal] = useState(() =>
    members.flatMap((m) => (m.external_name ? [m.external_name] : [])),
  );
  const [expected] = useState(current?.updated_at ?? null);
  const [note, setNote] = useState(current?.note ?? "");
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [allow, setAllow] = useState(false);
  const [serverOverlap, setServerOverlap] = useState(false);
  const [error, setError] = useState("");
  const qc = useQueryClient();
  const toast = useToast();
  const eligible = profiles.filter(
    (p) =>
      (p.active && p.activated_at && p.account_status === "approved") ||
      ids.includes(p.id),
  );
  const missing = ids.filter((id) => !profiles.some((p) => p.id === id));
  const conflicts = overlapAssignments(
    rows,
    templates,
    date,
    template,
    ids,
    external,
  );
  const conflict = conflicts.length > 0 || serverOverlap;
  const stale = expected !== (current?.updated_at ?? null);
  const change = () => {
    setAllow(false);
    setServerOverlap(false);
    setError("");
  };
  function addName() {
    const n = name.trim();
    if (!n) return;
    if (external.some((x) => x.toLowerCase() === n.toLowerCase())) {
      setError("This external name is already assigned.");
      return;
    }
    setExternal((v) => [...v, n]);
    setName("");
    change();
  }
  async function save() {
    if (stale || busy || (conflict && !allow)) return;
    setBusy(true);
    setError("");
    try {
      await saveShiftRoster({
        date,
        templateId: template.id,
        staff: ids,
        external,
        note,
        expected,
        allowOverlap: allow,
      });
      await qc.invalidateQueries({ queryKey: ["shifts"] });
      toast("Shift assignment saved");
      onSaved(date);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not save the roster";
      if (msg.toLowerCase().includes("overlapping")) {
        setServerOverlap(true);
        setAllow(false);
      }
      setError(msg);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="shift-between">
        <strong>Registered Staff</strong>
        <span className="tag primary">
          {ids.length + external.length} selected
        </span>
      </div>
      <input
        className="input"
        type="search"
        placeholder="Search staff by name or role"
        aria-label="Search staff"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="shift-staff-picker">
        {eligible
          .filter((p) =>
            `${p.full_name} ${p.role}`
              .toLowerCase()
              .includes(search.toLowerCase()),
          )
          .map((p) => (
            <label className="shift-check" key={p.id}>
              <input
                type="checkbox"
                checked={ids.includes(p.id)}
                disabled={busy}
                onChange={(e) => {
                  setIds((v) =>
                    e.target.checked
                      ? [...v, p.id]
                      : v.filter((x) => x !== p.id),
                  );
                  change();
                }}
              />
              <span className="shift-avatar">
                {(p.full_name || "?")
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((x) => x[0])
                  .join("")
                  .toUpperCase()}
              </span>
              <span className="shift-person">
                <strong>{p.full_name || "Unnamed staff"}</strong>
                <small>
                  {p.role}
                  {p.id === userId ? " · You" : ""}
                  {!p.active ? " · Inactive (existing assignment)" : ""}
                </small>
              </span>
            </label>
          ))}
        {missing.map((id) => (
          <label className="shift-check" key={id}>
            <input
              type="checkbox"
              checked
              disabled={busy}
              onChange={() => {
                setIds((v) => v.filter((x) => x !== id));
                change();
              }}
            />
            Historical Staff ({id.slice(0, 8)})
          </label>
        ))}
        {!eligible.length && !missing.length && (
          <p className="hint">No eligible registered staff.</p>
        )}
      </div>
      <div>
        <strong>External Staff (optional)</strong>
        <p className="hint">Roster only. No account or personal reminders.</p>
      </div>
      <div className="row">
        <input
          className="input"
          aria-label="External staff name"
          placeholder="Full name"
          maxLength={200}
          value={name}
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addName();
            }
          }}
        />
        <button
          className="btn btn-outline"
          disabled={busy || !name.trim()}
          onClick={addName}
        >
          Add
        </button>
      </div>
      {external.map((n) => (
        <div className="shift-external" key={n}>
          <span>{n}</span>
          <button
            className="btn btn-outline btn-sm"
            disabled={busy}
            aria-label={`Remove ${n}`}
            onClick={() => {
              setExternal((v) => v.filter((x) => x !== n));
              change();
            }}
          >
            Remove
          </button>
        </div>
      ))}
      <label className="field">
        Shift Note
        <textarea
          className="input"
          rows={2}
          maxLength={2000}
          value={note}
          disabled={busy}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional roster note"
        />
      </label>
      {conflict && (
        <div className="shift-warning stack-s" role="alert">
          <strong>Overlapping Assignments</strong>
          {conflicts.map((c, i) => (
            <p key={i}>
              {c.member.profile_id
                ? profiles.find((p) => p.id === c.member.profile_id)
                    ?.full_name ?? "Registered staff"
                : c.member.external_name}{" "}
              · {c.template.name} · {c.date}
            </p>
          ))}
          {serverOverlap && (
            <p>
              Another overlapping shift was detected on the server. Review
              before continuing.
            </p>
          )}
          <label className="shift-check">
            <input
              type="checkbox"
              checked={allow}
              onChange={(e) => setAllow(e.target.checked)}
              disabled={busy}
            />
            I have reviewed the overlap; save anyway.
          </label>
        </div>
      )}
      {stale && (
        <p className="error-box" role="alert">
          This roster changed while you were editing. Close and reopen the
          editor to avoid overwriting another person's changes.
        </p>
      )}
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
      <div className="shift-actions">
        <button className="btn btn-outline" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn btn-primary"
          disabled={
            busy ||
            stale ||
            (conflict && !allow) ||
            (!template.active && !current) ||
            !!name.trim()
          }
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save assignment"}
        </button>
      </div>
      {name.trim() && (
        <p className="hint">Add or clear the external name before saving.</p>
      )}
    </>
  );
}
