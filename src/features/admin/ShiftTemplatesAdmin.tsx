import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "../../shared/components/Toast";
import {
  ConfirmDialog,
  Empty,
  ErrorBox,
  Spinner,
  Tag,
} from "../../shared/components/ui";
import { Icon } from "../../shared/components/Icon";
import { hhmm } from "../../domain/clinical/dates";
import type { ShiftTemplate } from "../../domain/clinical/models";
import {
  createShiftTemplate,
  reviseShiftTemplate,
  setShiftTemplateActive,
} from "../../infrastructure/repositories/shifts";
import { useShiftTemplates } from "../shifts/hooks";
import { ShiftDialog } from "../shifts/ShiftDialog";
import "../shifts/shift-management.css";

function TemplateEditor({
  template,
  onClose,
}: {
  template: ShiftTemplate | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(template?.name ?? "");
  const [start, setStart] = useState(hhmm(template?.start_time ?? "08:00"));
  const [end, setEnd] = useState(hhmm(template?.end_time ?? "20:00"));
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  async function save() {
    setBusy(true);
    try {
      const fields = { name: name.trim(), start_time: start, end_time: end };
      if (template) await reviseShiftTemplate(template.id, fields);
      else await createShiftTemplate(fields);
      await qc.invalidateQueries({ queryKey: ["shifts"] });
      toast("Shift template saved");
      onClose();
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not save template",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <ShiftDialog
      title={template ? "Edit shift template" : "New shift template"}
      onClose={onClose}
      busy={busy}
    >
      <label className="field">
        Shift name
        <input
          className="input"
          value={name}
          maxLength={100}
          placeholder="e.g. Evening shift"
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="shift-two">
        <label className="field">
          Start time
          <input
            className="input"
            type="time"
            value={start}
            disabled={busy}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label className="field">
          End time
          <input
            className="input"
            type="time"
            value={end}
            disabled={busy}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
      </div>
      <p className="hint">
        An end time at or before the start means the shift ends the next day.
        Equal times represent a 24-hour shift.
      </p>
      {template && (
        <div className="shift-callout">
          If this template already has assignments, saving creates a new version
          and archives the original. Existing assignments keep their original
          times.
        </div>
      )}
      <div className="shift-actions">
        <button className="btn btn-outline" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn btn-primary"
          disabled={busy || !name.trim() || !start || !end}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save template"}
        </button>
      </div>
    </ShiftDialog>
  );
}
export function ShiftTemplatesAdmin() {
  const q = useShiftTemplates(true);
  const qc = useQueryClient();
  const toast = useToast();
  const [editor, setEditor] = useState<ShiftTemplate | null | undefined>(
    undefined,
  );
  const [archive, setArchive] = useState<ShiftTemplate | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = (q.data ?? []).filter((t) => showArchived || t.active);
  async function toggle() {
    if (!archive) return;
    setBusy(true);
    try {
      await setShiftTemplateActive(archive.id, !archive.active);
      await qc.invalidateQueries({ queryKey: ["shifts"] });
      toast(archive.active ? "Template archived" : "Template restored");
      setArchive(null);
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not update template",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="shift-management stack">
      <div className="shift-between">
        <h2 className="section-title">Shift Templates</h2>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => setEditor(null)}
        >
          <Icon name="plus" />
          New Template
        </button>
      </div>
      <p className="hint">
        Create as many shift types as needed. Archived templates retain all
        existing assignments.
      </p>
      <label className="shift-check">
        <input
          type="checkbox"
          checked={showArchived}
          onChange={(e) => setShowArchived(e.target.checked)}
        />
        Show archived templates
      </label>
      {q.isPending ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
      ) : !rows.length ? (
        <Empty title="No shift templates" />
      ) : (
        rows.map((t) => (
          <div className="card shift-card" key={t.id}>
            <div className="shift-between">
              <div className="shift-identity">
                <span className="shift-symbol">
                  <Icon name="calendar" />
                </span>
                <div>
                  <strong>{t.name}</strong>
                  <p className="hint">
                    {hhmm(t.start_time)}–{hhmm(t.end_time)}
                    {t.end_time <= t.start_time ? " (+1 day)" : ""}
                  </p>
                </div>
              </div>
              {!t.active && <Tag tone="warn">Archived</Tag>}
              <button
                className="btn btn-outline btn-sm"
                aria-label={`Actions for ${t.name}`}
                aria-expanded={menu === t.id}
                onClick={() => setMenu((v) => (v === t.id ? null : t.id))}
              >
                ⋮
              </button>
            </div>
            {menu === t.id && (
              <div className="shift-actions">
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    setEditor(t);
                    setMenu(null);
                  }}
                >
                  Edit
                </button>
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    setArchive(t);
                    setMenu(null);
                  }}
                >
                  {t.active ? "Archive" : "Restore"}
                </button>
              </div>
            )}
          </div>
        ))
      )}
      {editor !== undefined && (
        <TemplateEditor
          key={editor?.id ?? "new"}
          template={editor}
          onClose={() => setEditor(undefined)}
        />
      )}
      {archive && (
        <ConfirmDialog
          title={
            archive.active
              ? "Archive shift template?"
              : "Restore shift template?"
          }
          message={`${archive.name}. ${
            archive.active
              ? "No new assignments can be created using this template, but existing shifts remain visible."
              : "This shift type will be available for new assignments again."
          }`}
          confirmLabel={archive.active ? "Archive" : "Restore"}
          busy={busy}
          onCancel={() => setArchive(null)}
          onConfirm={() => void toggle()}
        />
      )}
    </section>
  );
}
